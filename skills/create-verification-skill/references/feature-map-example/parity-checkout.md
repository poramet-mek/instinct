# Checkout

Checkout lets a user review the cart and pay. The project must match the Figma frame `Checkout / Desktop 1440`, exported to `design/checkout/`.

## Sub-features

- `checkout-review` shows cart lines and the total.
- `checkout-pay` submits payment and opens the receipt.

## How to get to it (user POV)

- Choose `Checkout` in the cart drawer.

## Driving it with control-shop

Preconditions:

- Shop is healthy and the cart holds one seeded item.

- **Open checkout.** Run `control-shop browser click --role button --name "Checkout"`. The `Checkout` heading appears.
- **Pay.** Run `control-shop browser click --role button --name "Pay now"`. The receipt page opens.
- **Record transition.** Run `control-shop browser record --frames 30 --path artifacts/checkout/pay-transition/` around the `Pay now` click.

## Parity with Figma `Checkout / Desktop 1440`

Viewport 1440x900. Reference captures in `design/checkout/`, project captures in `artifacts/checkout/`. Image diff threshold 0.5% per element crop.

| Element | Look | Assets | States | Press result | Transition | Next |
| --- | --- | --- | --- | --- | --- | --- |
| Brand logo | 32px high, 24px from top-left | `assets/logo-wordmark.svg`, sha256 matches `design/checkout/logo.svg` | default only | routes to `/` | none | home page |
| `Pay now` button | 48x320px, radius 8, `#1F6FEB`, Inter 600 16px | lock icon `icons/lock-16.svg` left of label | default, hover `#1A5FD0`, pressed scale 0.98, disabled 40% opacity, loading spinner replaces lock | POST `/api/pay`, routes to `/receipt/<id>` | page slides left 240ms `ease-out` | `Back to shop` link returns to `/` |
| Card brand badge | 24x16px inside card field, right edge | `icons/visa.svg` for test card `4242` | hidden until 4 digits typed | none | fade in 120ms | none |
| `Edit cart` link | Inter 400 14px, underline on hover | none | default, hover, focus ring 2px | opens cart drawer | drawer slides in from right 200ms | closing the drawer returns focus to `Edit cart` |

## Gotchas

- The Figma frame does not specify the error state of `Pay now`. It stays `unspecified by reference` until the user decides.
- Record the transition with animations enabled. The harness default disables them for stable screenshots.
