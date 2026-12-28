# Gmail drafts: setup (optional)

ApplyMate can already write an email draft for any job with a recruiter
email (job page, "Write email draft"); you copy it or download it as a
`.txt` file. Saving it as a **Gmail draft** with your resume attached is
optional, and stays off until you add OAuth credentials. On 24 Dec 2026 none
were set in `backend/.env`, so the Gmail part has not been built yet.

ApplyMate will never send email. It will only create drafts; you open Gmail,
check the draft and press Send yourself.

## What it will use

| Item | Value |
| --- | --- |
| Google API | Gmail API |
| Scope | `https://www.googleapis.com/auth/gmail.compose` only (create and edit drafts). No read or send scope. |
| Cost | Free: a personal Google Cloud project, no billing account needed |
| Token file | `~/.config/applymate/gmail-token.json`, outside the project folder, file mode `600` |

The token is never written to the project, the database, logs or test
fixtures. Delete the token file, or remove access at
<https://myaccount.google.com/permissions>, to disconnect.

## Steps

1. Open <https://console.cloud.google.com/> and create a project, for
   example "ApplyMate local".
2. **APIs & Services → Library**: enable **Gmail API**.
3. **APIs & Services → OAuth consent screen** (Google Auth Platform):
   - User type: **External**. Publishing status: leave it on **Testing**.
   - Add your own Gmail address under **Test users**.
   - Scopes: add only `.../auth/gmail.compose`.
4. **Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**
   - Authorised redirect URI: `http://localhost:3004/gmail/oauth/callback`
5. Add the three values to `backend/.env` (do not share them or paste them
   anywhere else):

   ```sh
   GOOGLE_CLIENT_ID=...
   GOOGLE_CLIENT_SECRET=...
   GOOGLE_REDIRECT_URI=http://localhost:3004/gmail/oauth/callback
   ```

6. Ask Claude to build Phase 6 (Gmail drafts). It will add:
   - "Connect Gmail" (opens Google's consent page once, compose scope only)
   - "Save as Gmail draft" next to Copy and Download, attaching the active
     resume from `storage/resumes/`
   - tests with a fake Gmail API, and a test that no sending code exists

## Things to know

- While the consent screen is in **Testing**, Google expires the refresh
  token after 7 days, so you will need to click "Connect Gmail" again about
  once a week. That is normal for a personal, unverified app.
- `gmail.compose` is a restricted scope. For your own account as a test user
  no Google review is needed.
