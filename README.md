# College Portal

A college project for Uluberia Government Polytechnic. It brings notices, classroom posts, attendance, and the library into one website.

## Run it locally

Install Node.js 24, open the project folder in VS Code, and run these commands in the terminal.

```sh
npm ci
npm run build
npm start
```

Open [the portal](http://localhost:3000). The server creates a local SQLite database the first time it runs. For live frontend changes, run `npm run server` in one terminal and `npm run dev` in another. Open the address Vite prints.

## Test with demo accounts

After installing the dependencies and building the site, run `npm run demo`. The first run asks you to choose one password for the demo accounts. Future runs reuse the password saved in `server/demo.local/password`.

Open [the demo](http://localhost:3001) and use that password with one of these accounts:

| Role      | Sign-in ID                                    |
| --------- | --------------------------------------------- |
| Principal | Select Principal under Teacher sign in.       |
| Teacher   | `teacher-cst`, `teacher-me`, or `teacher-che` |
| Student   | `test-student` in CST semester 5              |

The demo listens on localhost and stores its records and password in the Git-ignored `server/demo.local/` folder. To change the demo password, edit its local password file and restart the demo.

## Find your way around the code

| File                  | What it does                                                           |
| --------------------- | ---------------------------------------------------------------------- |
| `src/App.jsx`         | Opens the right page and shows navigation for the signed-in role.      |
| `src/PublicPages.jsx` | Renders the homepage and public sections such as Institute and Notice. |
| `src/Workspace.jsx`   | Loads the class, attendance, or library view for the current user.     |
| `src/api.js`          | Sends requests from React to Express.                                  |
| `server/index.js`     | Starts Express, opens SQLite, and checks sign-in sessions.             |
| `server/accounts.js`  | Handles sign-in, enrollment codes, approvals, and account recovery.    |
| `server/classroom.js` | Handles classroom posts, semester promotion, and attendance.           |
| `server/library.js`   | Handles book copies, reservations, and loans.                          |
| `server/notices.js`   | Handles notices, their audiences, and attachments.                     |

## Signing in on a fresh local copy

- **Principal.** Open Teacher sign in, choose Principal, and use the password in `server/principal-password.local`.
- **Teacher.** Use a department teacher account, such as `teacher-cst`. Its password is in `server/department-credentials.local`. The principal can also create teacher accounts.
- **Student.** Ask a teacher for an enrollment code, use it during sign-up, and wait for approval before signing in.

Keep database and credential files on your own machine. Git ignores both.

## Principal sign-in on a hosted copy

1. In your hosting provider’s private environment settings, add `PRINCIPAL_PASSWORD` with the password you want to use. A password set this way must be 11 to 128 characters.
2. Deploy or restart the service so it reads the setting.
3. On the hosted site, open **Teacher sign in** and select **Principal**. Enter the password you set on the host.

The setting applies to the Principal account. Teacher and student accounts sign in with their own credentials.

When a reverse proxy connects to the portal over loopback, set `TRUST_LOOPBACK_PROXY=1` so sign-in limits use each visitor's IP. Keep the portal bound to loopback and have the proxy overwrite `X-Forwarded-For`, `X-Forwarded-Host`, and `X-Forwarded-Proto` with values it controls.
