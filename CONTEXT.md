# Echo — domain context

Live captions for events: an operator broadcasts speech; audience languages get machine-translated captions.

## Glossary

| Term | Meaning |
|------|---------|
| **Session** | One broadcast event instance with a permanent public slug, Audience languages, speech configuration, and Translation mappings. It is owned by the Operator who created it. A deleted Session's slug is never reused. |
| **Session lifecycle** | A Session is **ready**, **live**, or **deleting**. Ready Sessions may be configured, but may begin a Broadcast only when every earlier Broadcast is drained; live Sessions accept commits; deleting Sessions are unavailable and accept no further changes. Only a ready Session whose Broadcasts are drained and whose admitted caption retries have finished may enter deleting. |
| **Broadcast** | One live interval within a Session, from a successful start after transcription is connected until an explicit stop or loss of the active broadcaster. A Session has at most one active Broadcast, while different Sessions may be live concurrently. |
| **Lost Broadcast** | A Broadcast whose active broadcaster disappeared before declaring a Final commit ordinal. It remains unsealed and blocks another Broadcast until recovered or its unknown tail is explicitly abandoned. |
| **Abandoned tail** | The possibly unreceived end of a Lost Broadcast that the Operator explicitly relinquishes when no recoverable capture record remains. The Broadcast is then sealed at its highest server-known Commit ordinal. |
| **Broadcast ID** | The stable identity of one activated Broadcast, shared by every commit captured during that live interval. |
| **Broadcast sequence** | The server-assigned order of an activated Broadcast within its Session. |
| **Broadcast activity** | A Broadcast start, Accepted commit, or Broadcast stop. Session activity timestamps describe only these events, not creation or configuration edits. |
| **Operator** | A signed-in account that creates, manages, and broadcasts its own Sessions. Many Operators may exist on one deploy; each only sees and mutates Sessions they own. |
| **Operator access** | Email-and-password sign-in, optional account creation, sign-out, password change, and ownership checks on Operator capabilities. A valid session is required; owning the Session is required to change it. |
| **Signup gate** | Additional accounts may be created only when no account exists yet, or when the deployment sets `ALLOW_SIGNUP=true`. The first account can always be created. |
| **Segment** | One stored, finished caption outcome for one Accepted commit, carrying that commit's stable Commit ID and caption-order position along with source text, per-language translations, and a translated or failed status. A translated Segment contains every required audience translation. A failed Segment contains no partial translations and falls back to its source text. A Segment is never in-progress workflow state. |
| **Partial** | Interim Scribe v3 Live transcript for the current open utterance, optionally carrying draft speaker labels and turn-completion probability. Operator UI only; not a Segment; not translated. |
| **Speech commit** | Scribe v3 Live finalizes the current utterance using context-aware turn prediction (`commit_strategy=turn_prediction`, default) with VAD silence fallback, or explicit VAD (`commit_strategy=vad`). Produces the text that becomes a Segment. |
| **Commit-and-translate** | One workflow: accept a Scribe commit, translate its text for every required audience language, and produce its one atomic Segment outcome. Failed outcomes may be retried in any Broadcast state while the Session exists and is not deleting; retries reuse the same Accepted commit, Commit position, Mapping revision, and Segment. |
| **Accepted commit** | A Scribe commit registered for a Session with an immutable transcript snapshot, stable identity, optional diarized speaker ID and detected entities, and position in that Session's caption order. It owns initial translation and later retry progress; its latest finished Segment remains visible while a retry runs. |
| **Commit ID** | The stable identity of one Scribe commit, reused when that commit is retried. Reusing it with a different Session or transcript snapshot is a conflict. |
| **Commit ordinal** | The capture-assigned order of an Accepted commit within its Broadcast. |
| **Commit position** | The pair of Broadcast sequence and Commit ordinal that orders one Accepted commit within its Session. Request arrival, retries, and translation completion do not change it. |
| **Final commit ordinal** | The highest Commit ordinal declared when a Broadcast ends normally. Accepted positions are contiguous; the Broadcast is drained when every ordinal through it has its first finished translated or failed Segment. Later retries do not reopen drain or delay sealing. |
| **Rejected capture** | A finalized transcript snapshot that could not become an Accepted commit. It remains recoverable until the Operator exports or explicitly discards it. |
| **Translation mapping** | A Session rule that gives one source term or phrase an exact replacement in one Audience language. Source text, terms, and replacements use Unicode NFC; matching is case-insensitive where the source script has casing. A match may not begin or end inside a larger letter-or-number token in boundary-based scripts; scripts without word separators use literal substring matching. When terms overlap, the longest valid match claims the source span. A replacement is exact and is never remapped recursively. Outer whitespace is removed when saving while internal whitespace remains significant. Each case-insensitive source-term and Audience-language pair is unique. A Session may have at most 100 mappings, and each term or replacement may contain at most 200 Unicode characters. Other Audience languages translate the original source normally. Changes affect only commits accepted after the mapping is saved, including during a live Broadcast. |
| **Translation-mapping draft** | The Operator's editable, unsaved set of Translation mappings. It preserves row identity and user-entered values while editing, reports incomplete or invalid rows, and projects valid content into a Session creation or Mapping revision update. It is not itself a Mapping revision until saved. |
| **Mapping revision** | One immutable, canonical set of Translation mappings saved for a Session. The Session points to its current Mapping revision, and each Accepted commit points to the revision current when it was accepted so later edits cannot change its translation or retry. |
| **Mapping integrity failure** | A translation outcome in which a protected Translation mapping occurrence cannot be accounted for exactly once. It is a failed atomic Segment outcome rather than a partially repaired or published translation, and it is not retried automatically. |
| **Audience languages** | Caption languages the audience can read (configured directly as "Caption languages" when creating a Session). Scribe v3 Live runs in `multilang_mode=true` by default and detects the spoken language automatically; each commit translates into every Audience language other than the detected source language. |
| **Keyterm library** | Up to 10,000 domain vocabulary terms stored per Session and sent on Scribe v3 Live's first audio chunk (`keyterm_library`), complementing up to 100 active glossary-backed `keyterms` that also update live via `update_keyterms`. |
| **Speaker diarization** | Scribe v3 Live realtime speaker labeling (`diarize=true`) and optional name inference (`infer_speaker_names=true`), synced per Broadcast via `diarized_transcript`, `speakers_merged`, and `speaker_names`. When diarization is active (without entity redaction or transcript editing), committed utterances wait briefly for `diarized_transcript` and split multi-speaker commits into one Segment per speaker turn (falling back cleanly on timeout or disconnect). |

## Avoid

- Calling a committed transcript a “chunk” in product language — prefer **Segment** (stored) vs **Partial** (live interim).
- Treating Partials as translation input.
- Manual / timed force-commits for mic broadcast — Scribe v3 Live turn prediction (with VAD fallback) or VAD silence is the product commit strategy.
