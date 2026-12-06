# Terminal input is numbered, applied once and in order

Date: 2026-12-06

Who: storm-worker-keeper, approved by storm-lead (sto-9tv6)

Decision: Each terminal pane is a writer with its own UUIDv7 and numbers its input chunks from 0. A holder writes a chunk only when its number is the next it expects from that writer; a chunk below that is answered as done without being written, and one above it is refused with `InputOutOfOrder` naming the number expected. A writer the holder has not seen starts wherever it is. The browser keeps one write in flight: it resends the same chunk until it is confirmed, joins everything typed meanwhile into the next chunk, and on a refusal resends from the number given. WriteTerminal without a number (agents' terminal tools, old clients) is applied as before.

Why: The pane sent each chunk and ignored a failure, so a dropped chunk vanished from the middle of a line while later ones went. Retrying alone would type a chunk twice whenever the write landed but its answer was lost. Numbering makes a repeat harmless and a skip impossible, and one write in flight keeps typing within one round trip of the holder, a paste included.

Alternatives: Retrying each chunk without numbers (doubles a chunk whose answer was lost). Sending every chunk at once with numbers (correct, but a lost chunk makes every later one a refusal and a resend). Keeping writers' positions on disk so a restarted holder still knows them (more state for a narrow case).

Known limit: a holder that restarts while a chunk is in flight no longer knows the writer, so a resend of that last chunk is applied once more.
