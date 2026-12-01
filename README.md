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
