# Chat error states

This page lists the error states of the chat. Each failure shows a calm message. No failure stops the page.

## States

| Id | When | What the user sees | Bear |
|----|------|--------------------|------|
| E1 | Agent unreachable (502) | A turn: "The agents did not answer. Your message is safe." and a Retry button that sends the same message again. The composer keeps the text. | portrait |
| E2 | Slow reply | After 20 s, the pending line changes to "This is taking longer than usual." | map loop |
| E3 | Timeout (504) | "The agents took too long." Retry button. | portrait |
| E4 | Offline | A thin bar above the composer: "You are offline. Send is off until you reconnect." Send is disabled. The app listens to the `online` and `offline` events. | none |
| E5 | Bad component data or a card that throws | A small card: "Could not show this part. The text above still has the answer." | none |
| E6 | Session lost | A note: "Started a new session. Earlier messages are not in this session." | none |
| E7 | Invalid typed order | Under the composer: "Use each stop number once: 1 to 4." The message is not sent. | none |
| E8 | Schedule not saved | On the card: "Not saved yet" and Retry. | none |
| E9 | Empty reply | "The agents finished without a reply." Retry. | portrait |
| E10 | Bad request (400) | "Write a message first." Shown under the composer. | none |

The Paper artboard "Error states" shows the bear portrait next to E1, E3 and E9. The contract asked for the idle animation there. The Paper mock wins, so these states show the portrait.

## Rules

- E2, E4 and E6 use `role="status"`. E1, E3 and E9 use `role="alert"`.
- The UI does not show error text from the server. The route logs the error with `console.error`, and the UI shows the fixed text in the table.
- The code `agent_error` (the agent server returned an error) shows the E1 text.
- After E1, E3, E6 and E9, the composer keeps the message if the composer is empty.
- E6 shows in two cases. The route returns `session_lost`, or the reply has a session ID that is not the session ID that the app sent.
- E7 applies only when the latest card in the chat is a ranking, and the message holds only numbers with commas or spaces between them. A valid order holds each stop number one time.
- The Retry button on E8 sends the message "Save the schedule again."
- An error boundary is around each card. When a card throws, only that card shows the E5 text.

## HTTP status for each error code

| Code | Status | State |
|------|--------|-------|
| `bad_request` | 400 | E10 |
| `agent_unreachable` | 502 | E1 |
| `agent_error` | 502 | E1 |
| `timeout` | 504 | E3 |
| `session_lost` | 502 | E6 |
| `empty_reply` | 502 | E9 |

## How to make each state in mock mode

Run the UI without `AGENT_URL`. Then send these messages:

| State | Message or action |
|-------|-------------------|
| E1 | `hello #fail:agent_unreachable` |
| E2 | `plan #slow` (the reply comes after 25 s) |
| E3 | `hello #fail:timeout` |
| E4 | Turn off the network, for example with the offline mode of the browser tools. |
| E5 | `plan #badcard` |
| E6 | `hello #fail:session_lost` |
| E7 | Ask for a plan, then type `1, 1, 2` |
| E8 | Ask for a plan, then send `2 1 3 4 #unsaved` |
| E9 | `hello #fail:empty_reply` |
| E10 | Press Send with an empty composer, or send `x #fail:bad_request` |

Open `/states` to see every card and every state at once with mock data.
