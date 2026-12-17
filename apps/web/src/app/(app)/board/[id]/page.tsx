"use client";

import { use } from "react";

import { isBoardId } from "@teammate/shared";

import { BoardShell } from "@/components/board/BoardShell";
import { BoardInvalidLink } from "@/components/board/BoardStatus";

export default function BoardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  if (!isBoardId(id)) return <BoardInvalidLink />;
  return <BoardShell boardId={id} />;
}