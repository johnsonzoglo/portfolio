# Johnson Zoglo — Portfolio & JZ Market

A creator portfolio, local Stream Vault, and general marketplace for games, phones, laptops, cars, gadgets, and other products.

## Run locally

Node.js is required. From this folder, seed the owner email and password, then start the server:

```powershell
npm run seed:admin
npm start
```

Then open:

- Portfolio: <http://localhost:3000>
- Market: <http://localhost:3000/shop.html>
- Stream Vault: <http://localhost:3000/streams.html>
- Owner dashboard: <http://localhost:3000/admin.html>
- Business operations: <http://localhost:3000/admin.html#operations>
- Team access: <http://localhost:3000/admin.html#team>
- JZ Academy: <http://localhost:3000/learn.html>

You can also use the launcher:

```powershell
powershell -ExecutionPolicy Bypass -File .\server.ps1 -Port 3000
```

The password prompt hides the value while you type. There is no default admin password.

## Deploy with Dokploy

1. Create a Docker Compose service from this GitHub repository.
2. In the service's environment settings, set `ADMIN_EMAIL` to the owner's email address and `ADMIN_PASSWORD` to a private password of 12 to 200 characters.
3. Deploy using `docker-compose.yml`. The first startup creates the owner account and stores a salted password hash in the persistent data volume.
4. In **Domains**, route your domain to Compose service `portfolio`, container port `8000`, over HTTP inside the Docker network. Update the container port in any existing domain entry and redeploy. Sign in at `/admin.html` after the app starts.

The `portfolio_data_clean` and `portfolio_uploads_clean` named volumes preserve accounts, store data, and uploaded files across redeployments. Startup seeding applies only when there is no owner account. After successful setup, you can remove the password from the deployment environment and redeploy with the same volumes.

For an existing deployment, run `npm run seed:admin` in an interactive terminal in the `portfolio` container to update the original owner's email and password. Clear any old `ADMIN_EMAIL` and `ADMIN_PASSWORD` values in that terminal to use the prompts. Restart the service after rotating credentials to end active admin sessions.

The container health check uses `GET /api/health`. If the public domain returns a 502, verify the service and container port in Dokploy, then check the portfolio deployment logs. If the logs say owner setup was skipped, correct the owner environment variables and redeploy. The public site can start while owner setup is pending.

### Email and Academy card payments

Set these variables in the Dokploy service environment. The site can still take Market orders, track orders, and approve manual Academy payments before email or Stripe is configured.

| Variable | Value |
| --- | --- |
| `PUBLIC_BASE_URL` | The public HTTPS origin for checkout returns, order tracking, and lesson access links |
| `RESEND_API_KEY` | Resend sending API key |
| `MAIL_FROM` | Sender address on your verified Resend domain |
| `ADMIN_ALERT_EMAIL` | Inbox for new chat, order, and lesson request notifications |
| `STRIPE_SECRET_KEY` | Stripe API key for the selected test or live mode |
| `STRIPE_WEBHOOK_SECRET` | Signing secret for the endpoint below in the same mode |

Configure Stripe to send `checkout.session.completed` and `checkout.session.async_payment_succeeded` to `https://your-domain/api/academy/stripe-webhook`. Verify a Stripe test purchase and email delivery in staging before setting live keys. The Academy enables card checkout when the Stripe and email settings are present. Online card checkout unlocks an Academy course on the buyer's learner account. Market orders use the payment method selected at checkout.

Preserve the existing `/app/data` volume in deployments and filesystem backups. It holds purchases, support conversations, announcements, the mail queue, and the signing key used by private order and lesson links.

## Commerce features

- Products are stored in `data/products.json`.
- Orders are stored in `data/orders.json`.
- The owner dashboard manages product details, pricing, inventory, condition, visibility, and product photos.
- Guest checkout supports cash on delivery/collection and bank transfer after confirmation.
- Stock is checked and deducted by the server when an order is placed.
- Uploaded product photos are limited to PNG, JPEG, or WebP files under 5MB and stored in `assets/uploads/`.
- The operations center manages customers, delivery zones, tax, discounts, payments, refunds, reports, invoices, audit history, and backup/recovery.

The checkout confirmation includes a private tracking link. When email is configured, customers receive the same link in their confirmation email. Admins can open a tracking link from each order to share it with the customer.

## JZ Academy

The Academy runs on the same site as the portfolio and Market. Browse courses at `/learn.html`, then create a learner account or sign in to start learning. Free courses are accessible to signed-in learners. Paid courses require one payment to unlock every lesson and the course project. Progress and notes are saved to the learner's account.

Owners and managers manage the Academy from the **Academy → Courses** tab, upload MP4 or WebM lesson videos up to 100 MB, set each course to free or paid, enter its full-course price in USD, and publish the course. The **Learners** tab shows registered accounts, their course access, and lesson completion. Learners can pay by card when Stripe is configured, or request payment details. For manual payments, open **Academy → Payments** and select **Confirm payment** after receiving payment. This unlocks the course on the requesting learner's account, and an access confirmation email is queued if configured. Existing private lesson access links and codes can be redeemed by a signed-in learner to unlock their original course.

The data volume preserves learner accounts, course purchases, learning progress, course edits, access codes, and uploaded lesson videos. Starter videos are bundled with the app.

## Portfolio previews

Owners and managers can change each card's popup media under **Portfolio previews** in the admin dashboard. Upload a JPG, PNG, or WebP image up to 5 MB or an MP4 or WebM video up to 100 MB. You can also use a direct HTTPS media link. Save the preview to publish the change. The data and upload volumes preserve these settings and files.

## Stream storage

The Stream Vault is managed from the admin dashboard. Video metadata is stored in `data/streams.json`, and uploaded replay files are stored in the persistent `assets/uploads/` volume.
