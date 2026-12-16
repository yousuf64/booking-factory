# Factory setup · bot identities

The factory gives each agent role its own GitHub App, so every commit, review and comment says which role made it, and each role only has the access it needs. You create the apps once; the workflows mint short-lived tokens from them on every run.

## 1. Create the two apps

GitHub → your avatar → **Settings → Developer settings → GitHub Apps → New GitHub App**. Create both apps with these settings:

| Setting | `factory-coder` | `factory-reviewer` |
|---|---|---|
| GitHub App name | e.g. `booking-factory-coder` (must be unique on GitHub) | e.g. `booking-factory-reviewer` |
| Homepage URL | the repo URL | the repo URL |
| Webhook → Active | **unticked** | **unticked** |
| Repository permissions → Contents | **Read and write** | Read-only |
| Repository permissions → Pull requests | Read and write | **Read and write** |
| Repository permissions → Issues | Read and write | Read and write |
| Repository permissions → Checks | — | Read-only |
| Repository permissions → Actions | Read-only | Read-only |
| Repository permissions → Metadata | Read-only (automatic) | Read-only (automatic) |
| Where can this app be installed? | Only on this account | Only on this account |

Issues *write* is only used to comment when an agent stops and explains why; labels are set by the workflows, not the agents.

For each app after creating it:

1. Note the **App ID** (top of the app's settings page).
2. **Generate a private key** (bottom of the page). A `.pem` file downloads.
3. **Install App** (left menu) → *Only select repositories* → `booking-factory`.

## 2. Store the IDs and keys in the repo

Run these in your own terminal (the key never needs to pass through anyone else):

```bash
gh variable set FACTORY_CODER_APP_ID --repo yousuf64/booking-factory --body "<coder app id>"
gh variable set FACTORY_REVIEWER_APP_ID --repo yousuf64/booking-factory --body "<reviewer app id>"
gh secret set FACTORY_CODER_PRIVATE_KEY --repo yousuf64/booking-factory < path/to/coder.private-key.pem
gh secret set FACTORY_REVIEWER_PRIVATE_KEY --repo yousuf64/booking-factory < path/to/reviewer.private-key.pem
```

Then delete the downloaded `.pem` files, or keep them somewhere safe.

## 3. Tell the workflows the bot names

The router recognises each role by its bot login, `<app-slug>[bot]` (the slug is the app name in lower case, as shown in the app's public URL):

```bash
gh variable set FACTORY_CODER_BOT --repo yousuf64/booking-factory --body "booking-factory-coder[bot]"
gh variable set FACTORY_REVIEWER_BOT --repo yousuf64/booking-factory --body "booking-factory-reviewer[bot]"
```

## 4. Check

```bash
gh variable list --repo yousuf64/booking-factory
gh secret list --repo yousuf64/booking-factory
```

You should see the two app IDs and the two bot names as variables, and `CLAUDE_CODE_OAUTH_TOKEN` plus the two private keys as secrets.

## Rotating a key

Generate a new private key on the app's page, store it with `gh secret set` as above, then delete the old key on the app's page.

## 5. Designer app (slice 2: briefs)

The three design roles (spec, architect, planner) share one app. They write documents on a design branch, open the design PR and comment; none of them approves anything, so one identity is enough. Run names still say which role ran.

| Setting | `factory-designer` |
|---|---|
| GitHub App name | e.g. `booking-factory-designer` |
| Homepage URL | the repo URL |
| Webhook → Active | **unticked** |
| Repository permissions → Contents | **Read and write** (push `factory/brief-<n>`) |
| Repository permissions → Pull requests | Read and write (open the design PR, comment) |
| Repository permissions → Issues | Read and write (ask questions on the brief) |
| Repository permissions → Metadata | Read-only (automatic) |
| Where can this app be installed? | Only on this account |

Note the App ID, generate a private key, install it on `booking-factory` only, then in your own terminal:

```bash
gh variable set FACTORY_DESIGNER_APP_ID --repo yousuf64/booking-factory --body "<designer app id>"
gh secret set FACTORY_DESIGNER_PRIVATE_KEY --repo yousuf64/booking-factory < path/to/designer.private-key.pem
gh variable set FACTORY_DESIGNER_BOT --repo yousuf64/booking-factory --body "booking-factory-designer[bot]"
```

The bot name must match the app's slug exactly: the router counts the spec's question rounds by it.
