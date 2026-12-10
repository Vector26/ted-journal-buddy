/**
 * Session log: one JSONL file per session at <state>/logs/YYYY/MM/DD/HHMMSS-<id>.jsonl, one event per line,
 * in the order things happened. `bin/ted-log` prints them as a plain linear transcript.
 * Logging must never break a chat, so every write swallows its own errors.
 */
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { stateDir } from "./journal.ts";

const p2 = (n: number) => String(n).padStart(2, "0");

export function logPath(sessionId: string, at = new Date(), dir = stateDir()): string {
	const stamp = `${p2(at.getHours())}${p2(at.getMinutes())}${p2(at.getSeconds())}`;
	return join(dir, "logs", String(at.getFullYear()), p2(at.getMonth() + 1), p2(at.getDate()), `${stamp}-${sessionId.slice(0, 8)}.jsonl`);
}

export type LogEvent = { ev: string } & Record<string, unknown>;

export function makeLogger(sessionId: string, at = new Date(), dir = stateDir()) {
	const file = logPath(sessionId, at, dir);
	return (e: LogEvent): void => {
		try {
			mkdirSync(join(file, ".."), { recursive: true });
			appendFileSync(file, `${JSON.stringify({ t: Date.now(), ...e })}\n`);
		} catch {
			/* never break a chat over a log line */
		}
	};
}
