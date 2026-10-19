import type { InputImage } from "@imaginate/shared";

/** Payload handed from the History page to the Generate page when reusing an entry. */
export interface ReusePayload {
  model: string | null;
  prompt: string;
  images: InputImage[];
}

let pending: ReusePayload | null = null;

/** Stash a generation for the Generate page to pick up on its next mount. */
export function setPendingReuse(payload: ReusePayload) {
  pending = payload;
}

/** Consume the stashed payload — returned once, then cleared. */
export function takePendingReuse(): ReusePayload | null {
  const payload = pending;
  pending = null;
  return payload;
}