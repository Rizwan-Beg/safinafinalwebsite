# Inventory Management Extension

This extension adds an inventory workflow to Medusa Admin without replacing Medusa's native product, user, or inventory modules.

## What is included

- **Inventory Control** (`/app/inventory`): search stock, receive stock, issue stock, and view the recent movement history.
- **Inventory Reports** (`/app/inventory-reports`): low-stock and stock-value reports, with CSV export.
- **Analytics** (`/app/analytics`): inventory KPI cards and a low-stock attention table.
- **Audit trail**: each manual stock movement is stored in `inventory_adjustment` with quantities before and after the change, its reason, location, and the signed-in admin ID.

## Setup

Run the migration after pulling this change:

```bash
cd apps/backend
npx medusa db:migrate
```

Start the backend as normal:

```bash
npm run dev
```

Log into Medusa Admin at `/app`. Medusa's built-in admin users provide separate email/password credentials; add additional staff through the standard Admin user management screens.

## Operational notes

- The quantity remains in Medusa's Inventory Module. The audit module does not maintain a second stock balance.
- A stock-out is rejected when it would take available stock below zero.
- The low-stock threshold is `5` by default. A product-specific threshold can be set through `PUT /admin/inventory` with `product_id` and `threshold`.
- The fresh-install seed uses varied levels including low and zero stock so the reports are demonstrable immediately.
