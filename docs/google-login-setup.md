# Google sign-in setup

ApplyMate signs people in with their Google account. A first sign-in creates
the account. Who may sign in depends on `SIGNUP_MODE`:

- `allowlist` (the default): only the emails in `ALLOWED_EMAILS`.
- `open`: anyone with a verified Google email. Use this for a public app.

`BLOCKED_EMAILS` keeps an account out in both modes and ends its sessions at
once. Until the Google client ID and secret are set (and, in allowlist mode,
at least one allowed email), nobody can sign in. The Google client is free.

How it works is in `decisions.md` (D-032, D-039). The code is in
`backend/src/auth/`.

## 1. Create the Google client (about 10 minutes)

1. Open https://console.cloud.google.com/ and sign in with your **personal**
   Google account.
2. Create a project, for example "ApplyMate".
3. Open **Google Auth Platform** (it is also under APIs & Services → OAuth
   consent screen).
   - **Branding:** app name "ApplyMate" and your support email.
   - **Audience:** choose **External**.
     - For yourself or a few people, leave it in **Testing** and add each
       account under **Test users**. In Testing, only test users can sign in,
       whatever `SIGNUP_MODE` says.
     - For open sign-up, click **Publish app** so the status is **In
       production**. Otherwise strangers are refused by Google before they
       reach ApplyMate. Google may ask for a home page and privacy policy
       link at this point.
   - **Data access:** nothing to add. ApplyMate asks only for `openid` and
     `email`, which Google does not need to review.
4. Open **Clients**, then **Create client**:
   - Application type: **Web application**
   - Name: `ApplyMate`
   - **Authorized redirect URIs**: add one line for each address you open
     the app at:
     - On this Mac: `http://localhost:3001/api/auth/google/callback`
     - On a server: `https://YOUR-DOMAIN/api/auth/google/callback`
5. Click **Create** and copy the **Client ID** and **Client secret**. Keep
   the secret private: never put it in chat, git or a screenshot.

## 2. Put the values in the settings file

On this Mac, edit `backend/.env`:

```sh
AUTH_MODE=google
PUBLIC_URL=http://localhost:3001
GOOGLE_CLIENT_ID=...apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=...
ALLOWED_EMAILS=you@gmail.com
LOCAL_OWNER_EMAIL=you@gmail.com
```

On a server, put the same values in `deploy/.env` (see `deployment.md`).

- `PUBLIC_URL` must match the redirect URI exactly, apart from the
  `/api/auth/google/callback` part. On this Mac use `localhost`, not
  `127.0.0.1`. If you open the app at `127.0.0.1:3001`, sign-in first
  moves you to `localhost:3001`.
- More than one person: separate the emails with commas.
- **Open sign-up:** add `SIGNUP_MODE=open`. `ALLOWED_EMAILS` can then stay
  empty. To keep someone out, add them to `BLOCKED_EMAILS`.
- **`LOCAL_OWNER_EMAIL`:** your own Google address. Signing in with it
  opens the data this Mac already has (resume, applications, scores; the
  built-in `local` user), so the app is the same with sign-in on or off.
  Leave it out and your first sign-in creates a new, empty account. This
  account cannot be deleted from the Profile page (D-047).
- Then restart the backend.

## 3. Check it

1. Open http://localhost:3001. You are sent to the landing page
   (`/login`), with **Log in** at the top (and **Sign up** in open mode).
2. Click **Sign in with Google** and pick the allowed account. You come back
   to the page you wanted. The sidebar shows your email, and the Sign out
   button sits next to the theme button.
3. `curl -s http://localhost:3001/api/jobs` answers `401` (no session).

## What the sign-in page messages mean

| Message | Cause |
|---|---|
| "not set up on this server yet" | `GOOGLE_CLIENT_ID` or `GOOGLE_CLIENT_SECRET` is empty, or (allowlist mode) `ALLOWED_EMAILS` is empty |
| "not allowed to use ApplyMate" | Allowlist mode: that account is not in `ALLOWED_EMAILS` or is in `BLOCKED_EMAILS`, or it is not a test user in Google (step 1.3) |
| "cannot use ApplyMate. Use a Google account with a verified email" | Open mode: the account's email is not verified with Google, or it is in `BLOCKED_EMAILS` |
| "took too long or was opened in another browser" | More than 10 minutes passed, the backend restarted, or the app was opened on a different address than `PUBLIC_URL` |
| "Google could not finish the sign-in" | Wrong client secret, or the redirect URI in Google does not match `PUBLIC_URL` |
| "Too many sign-in attempts" | More than 20 tries in 10 minutes from one address |

Google's own error page "redirect_uri_mismatch" means step 1.4 is missing
the exact address.

## Turning sign-in off

`AUTH_MODE=off` is for one computer that nobody else can reach. The server
will not start with it when `NODE_ENV=production` (the Docker setup).

## Sources

- https://developers.google.com/identity/openid-connect/openid-connect
- https://developers.google.com/identity/openid-connect/reference
- https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
- https://developer.mozilla.org/en-US/docs/Web/Security/Authentication/Session_management
