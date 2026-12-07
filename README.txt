VANILLA SMP PORTAL - LOCAL PROTOTYPE

FILES
- index.html: home, sign up, login, dashboard, members, admin console, etc.
- style.css: neon purple/cyan interface
- app.js: local account/application/admin logic
- Screenshot_20260410-141419.jpg: original background

HOW TO RUN
1. Extract the ZIP.
2. Keep all files in the same folder.
3. Open index.html in a modern browser.
4. Create an account, log in, and test the dashboard.
5. Open the menu > Admin console.

ADMIN PASSWORD
The starter password is:
CHANGE-ME-VANILLA-ADMIN

Change ADMIN_PASSWORD near the top of app.js before using the prototype.

IMPORTANT LIMITATIONS
This is a browser-local prototype, NOT a secure multi-user website:
- localStorage belongs to one browser profile on one device.
- Different visitors do not share accounts, applications, approvals, or member lists.
- The admin password and logic are in client-side JavaScript and can be inspected/bypassed.
- Passwords are stored locally in browser storage and are not protected like real account credentials.
- Notifications only work inside the same browser environment; there are no remote push notifications.
- Export/import can move a backup manually between devices, but does not create live synchronization.

For real shared accounts and admin-only approvals across visitors, a hosted database with server-enforced access control is required.
