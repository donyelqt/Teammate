terraform {
  required_version = ">= 1.6.0"

  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.0"
    }
  }

  # Remote state. Uncomment and fill in once the bucket + lock table exist.
  # Local state holds the Cloudflare token in plaintext, so remote state is
  # required before anyone else runs apply.
  #
  # backend "s3" {
  #   bucket         = "teammate-tfstate"
  #   key            = "edge/terraform.tfstate"
  #   region         = "us-east-1"
  #   dynamodb_table = "teammate-tfstate-locks"
  #   encrypt        = true
  # }
}

provider "cloudflare" {
  api_token = var.cloudflare_api_token
}

variable "cloudflare_api_token" {
  description = "Cloudflare API token. Scoped to Edit DNS, Edit Zone Settings, Zone WAF."
  type        = string
  sensitive   = true
}

variable "zone_id" {
  description = "Cloudflare zone id for the apex domain."
  type        = string
}

variable "domain" {
  description = "Apex domain, e.g. teammate.example.com"
  type        = string
}

variable "web_origin" {
  description = "Hostname of the Next.js origin on Vercel, e.g. teammate.vercel.app"
  type        = string
}

variable "environment" {
  description = "Deployment environment. Used for naming and WAF strictness."
  type        = string
  default     = "production"

  validation {
    condition     = contains(["production", "staging", "preview"], var.environment)
    error_message = "environment must be production, staging, or preview."
  }
}

locals {
  api_hostname = "api.${var.domain}"
  web_hostname = var.domain
  name_prefix  = "teammate-${var.environment}"
  # Production gets the strict WAF profile; previews stay permissive so
  # deploy previews are not blocked by rules tuned for live traffic.
  waf_paranoia = var.environment == "production" ? "HIGH" : "LOW"
}

# ---------------------------------------------------------------------------
# DNS
# ---------------------------------------------------------------------------
# The API is a Cloudflare Worker (ADR 0002), not an external origin, so
# api.<domain> is a Worker route, not a CNAME to a host. Routing the hostname
# to the Worker keeps TLS/WAF/rate-limit in one place and removes a second
# origin. The web apex and www stay on Vercel.
resource "cloudflare_workers_route" "api" {
  zone_id = var.zone_id
  # The script name matches the Worker deployed by the wrangler pipeline
  # (apps/api/wrangler.jsonc). Wrangler owns script content, bindings, and
  # compatibility; Terraform owns the route that points at it.
  pattern = "api.${var.domain}/*"
  script  = "teammate-api"
}

resource "cloudflare_dns_record" "web" {
  zone_id = var.zone_id
  name    = local.web_hostname
  content = var.web_origin
  type    = "CNAME"
  proxied = true
  ttl     = 1
  comment = "${local.name_prefix} web origin (Vercel)"
}

resource "cloudflare_dns_record" "www" {
  zone_id = var.zone_id
  name    = "www.${var.domain}"
  content = local.web_hostname
  type    = "CNAME"
  proxied = true
  ttl     = 1
  comment = "${local.name_prefix} www redirect target"
}

# ---------------------------------------------------------------------------
# TLS (per-setting; cloudflare_zone_settings_override was removed in v5)
# ---------------------------------------------------------------------------
# SSL = strict, min TLS 1.2, HTTP→HTTPS. Set per setting via cloudflare_zone_setting.
resource "cloudflare_zone_setting" "ssl" {
  zone_id    = var.zone_id
  setting_id = "ssl"
  value      = "strict"
}

resource "cloudflare_zone_setting" "always_use_https" {
  zone_id    = var.zone_id
  setting_id = "always_use_https"
  value      = "on"
}

resource "cloudflare_zone_setting" "min_tls_version" {
  zone_id    = var.zone_id
  setting_id = "min_tls_version"
  value      = "1.2"
}

# ---------------------------------------------------------------------------
# Cache rules (v5: rules is a list; action_parameters is a nested object)
# ---------------------------------------------------------------------------
# Static Next.js assets are immutable and content-hashed, so they cache hard.
resource "cloudflare_ruleset" "cache" {
  zone_id = var.zone_id
  name    = "${local.name_prefix} static cache"
  kind    = "zone"
  phase   = "http_request_cache_settings"

  rules = [
    {
      action      = "set_cache_settings"
      expression  = "(starts_with(http.request.uri.path, \"/_next/static\"))"
      description = "Immutable Next.js build assets"
      enabled     = true
      action_parameters = {
        cache = true
        edge_ttl = {
          mode    = "override_origin"
          default = 31536000
        }
        browser_ttl = {
          mode    = "override_origin"
          default = 31536000
        }
      }
    },
    # API GETs are cacheable only when the handler marks them so. The cache key
    # includes the Authorization header so one user's response is never served to
    # another.
    {
      action      = "set_cache_settings"
      expression  = "(http.host eq \"${local.api_hostname}\" and http.request.method eq \"GET\")"
      description = "Authenticated API GETs, keyed by token"
      enabled     = true
      action_parameters = {
        cache = true
        edge_ttl = {
          mode    = "respect_origin"
          default = 60
        }
        cache_key = {
          custom_key = {
            header = {
              include = ["Authorization", "Accept-Language"]
            }
          }
        }
      }
    },
    # Everything mutable is bypassed. A cached mutation is a lost write.
    {
      action      = "set_cache_settings"
      expression  = "(http.host eq \"${local.api_hostname}\" and not http.request.method eq \"GET\")"
      description = "Never cache API writes"
      enabled     = true
      action_parameters = {
        cache = false
      }
    },
  ]
}

# ---------------------------------------------------------------------------
# Rate limiting
# ---------------------------------------------------------------------------
resource "cloudflare_ruleset" "ratelimit" {
  zone_id = var.zone_id
  name    = "${local.name_prefix} rate limits"
  kind    = "zone"
  phase   = "http_ratelimit"

  # Sign-in is the cheapest brute-force surface. Five attempts per minute per IP
  # keeps OTP spraying bounded even if the origin is not enforcing its own.
  rules = [
    {
      action      = "block"
      expression  = "(http.host eq \"${local.api_hostname}\" and starts_with(http.request.uri.path, \"/auth/otp\"))"
      description = "OTP brute-force protection"
      enabled     = true
      ratelimit = {
        characteristics     = ["ip.src"]
        period              = 60
        requests_per_period = 5
        mitigation_timeout  = 300
      }
    },
    # General API write ceiling. Generous for a single user, hostile to a flood.
    {
      action      = "block"
      expression  = "(http.host eq \"${local.api_hostname}\" and not http.request.method eq \"GET\")"
      description = "Write flood ceiling"
      enabled     = true
      ratelimit = {
        characteristics     = ["ip.src"]
        period              = 60
        requests_per_period = 120
        mitigation_timeout  = 60
      }
    },
  ]
}

# ---------------------------------------------------------------------------
# WAF
# ---------------------------------------------------------------------------
resource "cloudflare_ruleset" "waf" {
  zone_id = var.zone_id
  name    = "${local.name_prefix} waf"
  kind    = "zone"
  phase   = "http_request_firewall_managed"

  # A managed ruleset group. Paranoia follows environment so previews are not
  # blocked by rules tuned for live traffic.
  rules = [
    {
      action      = "execute"
      expression  = "true"
      description = "Managed ruleset, paranoia ${local.waf_paranoia}"
      enabled     = true
      action_parameters = {
        id      = "efb7b8c949ac4710a8f485cc034f93e5"
        version = "latest"
        overrides = {
          rules = [
            {
              id              = "e3a3f0e1e5f14ba6a7e9f2b8c3d4e5f6"
              action          = "block"
              enabled         = true
              score_threshold = local.waf_paranoia == "HIGH" ? 40 : 60
            },
          ]
        }
      }
    },
    # The API Worker is never a crawl target. Bots are blocked, not challenged,
    # because a challenge on a JSON endpoint is wasted round trips.
    {
      action      = "block"
      expression  = "(http.host eq \"${local.api_hostname}\" and cf.bot_management.score le 10 and not http.user_agent contains \"FastAPI\")"
      description = "Block obvious bots from the API"
      enabled     = true
    },
  ]
}

# ---------------------------------------------------------------------------
# Page rules for redirects
# ---------------------------------------------------------------------------
resource "cloudflare_page_rule" "www_redirect" {
  zone_id  = var.zone_id
  target   = "www.${var.domain}/*"
  status   = "active"
  priority = 1

  actions = {
    forwarding_url = {
      url         = "https://${var.domain}/$1"
      status_code = 301
    }
  }
}