# Society Cart · Three-minute competition demo

**Opening line**  
“Nine neighbours have already ordered rice. Watch what happens to all nine bills when one more household joins.”

## Before the judges arrive

Sign in with a dedicated presenter account. Choose **Switch society → Start a private demo**. New accounts can start from the join screen. Each launch creates a separate sample society. Keep the browser at 100% zoom. Prepare a second local tab with its own fresh demo if presenting from the cloud.

The demo simulates nine households in Maple Grove. All three roles belong to the presenter in this society alone. Sample orders use the normal pricing and fulfilment engine. The grocery assistant uses local catalogue matching here. Groq is optional in ordinary societies. Checkout and invitations are disabled in the private demo.

| Time | Show | Say |
| --- | --- | --- |
| 0:00–0:25 | Resident dashboard, nine orders, next rice tier | “The local kirana sets the price for each quantity. Every flat can see how close we are.” |
| 0:25–0:55 | In Grocery assistant enter `5 kg rice, 2 kg atta, 1 L milk`. Send, confirm **Use 1 × Basmati Rice (5 kg)** and select **Add to bag**. Scroll back to the price preview. | “The assistant asks which rice I meant. The tenth rice pack takes the price from ₹500 to ₹470 for every household.” |
| 0:55–1:25 | **Confirm order**, show **My order**, then return to **Shop**. | “This household pays ₹646 against ₹684 retail. Confirmed orders now save the group ₹344.” |
| 1:25–2:00 | **Society coordinator → Close & compile**. Confirm, show the item totals, switch to the flat list and point out **Export CSV**. | “The coordinator gets one buying list and ten separate bills. Closing the round locks those rates.” |
| 2:00–2:35 | **Kirana merchant → Fulfilment**. Show the packing CSV, choose **Mark all packed**, confirm, then show **Inventory**. | “The shop gets one order for 22 packs. Marking it packed updates stock once.” |
| 2:35–3:00 | Coordinator collection view and resident receipt | “The coordinator tracks handover by flat. The kirana keeps the sale, and every buyer can check their own savings.” |

## Numbers behind the demo

| Product | Total | Retail | Group rate | Combined saving |
| --- | ---: | ---: | ---: | ---: |
| Rice, 5 kg | 10 | ₹500 | ₹470 | ₹300 |
| Atta, 1 kg | 11 | ₹60 | ₹56 | ₹44 |
| Milk, 1 L | 1 | ₹64 | ₹64 | ₹0 |

The combined order is ₹5,380 against ₹5,724 retail. These are sample order values. No money changes hands.

## Recovery

If the assistant is unavailable, manually add one rice pack, two atta packs and one milk pack. If the round has closed or the draft was changed, select **Switch society → Start a private demo**. The earlier round stays saved. Use the local build if the venue connection fails.

## Pilot discussion

- **Privacy** · Ordinary residents see their own bills and pooled demand. The coordinator and assigned merchant can see flat-level fulfilment information. Society chat is shared.
- **Pricing** · Rates follow merchant-approved product tiers. Before closing, other edits can move the price up or down.
- **Validation** · This walkthrough uses synthetic orders. Report live customer adoption and savings only after measuring them in a supervised trial.
