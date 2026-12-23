import http from 'k6/http';
import { check } from 'k6';

const VUS = Number(__ENV.VUS || 60);
export const options = {
  scenarios: {
    load: {
      executor: 'constant-vus',
      vus: VUS,
      duration: __ENV.DURATION || '20s',
    },
  },
  thresholds: { http_req_failed: ['rate<0.01'] },
};

const BASE = __ENV.BASE || 'http://127.0.0.1:8787';
const TOKEN = __ENV.TOKEN;
const BOARD = __ENV.BOARD || 'eeeeeeee-9999-9999-9999-999999999999';

export default function () {
  const headers = { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' };
  const cards = http.get(`${BASE}/api/v1/boards/${BOARD}/cards`, { headers, tags: { ep: 'cards' } });
  const lists = http.get(`${BASE}/api/v1/boards/${BOARD}/lists`, { headers, tags: { ep: 'lists' } });
  check(cards, { 'cards 200': (r) => r.status === 200 });
  check(lists, { 'lists 200': (r) => r.status === 200 });
}
