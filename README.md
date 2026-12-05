# Dripvault

Resale storefront for streetwear and sneakers.

- `public/index.html`: the store. Loads its items from `/api/products`.
- `public/admin.html` (at `/admin`): password-protected page for adding, editing, putting on sale, marking sold and deleting items, with photo upload.
- `api/`: Vercel functions. Items are kept as `products.json` in Vercel Blob, photos under `products/`.

Environment variables on Vercel:
- `ADMIN_PASSWORD`: the password for `/admin`.
- `BLOB_READ_WRITE_TOKEN`: added automatically when the Blob store is connected.

Checkout is not connected yet: the bag works, but no payment is taken.
