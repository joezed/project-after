# the after project
## the post break-up best friend

a slow, calm break-up journal that's designed to be deleted.

### what it does
- **onboarding**: after talks to you one line at a time and learns your name, their name (optional) and when it ended
- **check in**: pick how you feel (😭 😔 😐 🙂 😊), tag feelings, optionally write about it. as often as you like
- **write**: free journalling, with optional prompts
- **journal**: everything you've written and logged, newest first. delete single entries
- **how far i've come**: days since the break-up, milestones, mood chart with a 7-day average, trend, first week vs this week, most common feelings, and something you wrote a while ago
- **unsent letter**: write to them, then let it go. never saved
- **breathe**: a one-minute guided breath (offered automatically on low days)
- **help**: UK support lines (Samaritans, Shout, CALM, NHS 111), one tap away at all times
- **graduation**: after a few steady weeks, after suggests you might not need it any more and offers to delete everything
- **settings**: edit details, change pace, back up / restore, delete everything

### privacy
everything is stored in the browser's `localStorage` under the key `after.v1`. nothing is sent anywhere; fonts are self-hosted.
browsers can clear this data (Safari after ~7 days without a visit), so users should download a backup from settings.

### structure
- `index.html` landing, `about.html`, `app.html` the app
- `res/js/store.js` data model, migration from the 0.2 keys, backup/restore
- `res/js/convo.js` conversation engine (typing, tap-to-speed-up, inputs, cancellation)
- `res/js/insights.js` mood maths and the chart
- `res/js/app.js` all the flows and copy
- `res/style.css` styles; `res/fonts/` Lexend (SIL OFL, see `OFL.txt`)

no build step. serve the folder with any static server, e.g. `python3 -m http.server`.
