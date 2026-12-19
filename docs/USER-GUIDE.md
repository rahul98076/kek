# kek User Guide

This guide explains how to use kek on your phone and computer for everyday orders, baking, packing, and payments.

## 1. Open kek on your phone

1. Check that the **Tailscale** app is turned on and connected.
2. Ask Rahul for the kek link (for example, `https://servo1.<your-tailnet>.ts.net/`) and open it in your phone browser.
3. Tap the menu icon (`☰`) in the top-right corner to move between **Orders**, **Calendar**, **Prep**, **Inventory**, **Reports**, and **Help**.

![Mobile navigation menu](user-guide/images/02-mobile-menu.png)

At the bottom of the menu, you can switch between **Light / Dark / System** modes.

### Add kek to your Home Screen

Adding kek to your Home Screen lets you open it like a normal app.

- **Android (Chrome):** Tap the three dots (`⋮`) in the top-right corner, tap **Add to Home screen**, and tap **Install** or **Add**.
- **iPhone (Safari):** Tap the **Share** button at the bottom of the screen, scroll down, tap **Add to Home Screen**, and tap **Add**.

## 2. Take a new order

1. Open **Orders** and tap **New order**.
2. In **Customer & season**, search for an existing customer by name or phone and tap their name.
   If they are a new customer, tap **New customer**, fill in **Name**, **Phone**, and **Address**.
3. Check the **Season** and **Placed date**, then choose the **Due date**.
   You can also add a **Due time (optional)** or choose a **Due slot (optional)** (`Morning`, `Afternoon`, `Evening`, or `Night`).
4. Under **Fulfilment**, tap **Pickup** or **Delivery**.
   For **Delivery**, check the **Delivery address**, pick a **Delivery partner** if needed, enter **Delivery fee (Rs.)**, and pick **Fee mode**:
   - **Add to bill** adds the delivery fee to the customer's total.
   - **Customer pays rider** records the fee for reference without adding it to your bill total.
5. Under **Items**, choose a cake, sweet, or box from **Add menu item** and tap **Add item**.
   - **Eggless items:** Pick the eggless option from the menu, or tick **Eggless** on the item card if an eggless version exists.
   - **Assorted Sweets Box:** When you add a box, its **Box contents (per unit)** open automatically so you can adjust items or weights.
     Tap **Eggless swap** to switch every item that has an eggless version in one tap.
   - **Custom box:** Tap **Add empty custom box**, or choose a template in **Custom box from template...** and tap **Use template**.
     Add or remove items, then tap **Suggest price** to calculate a price from your menu rates.
     Check the message under the box for any skipped items without a reference price, and adjust **Unit price (Rs.)** if needed.

![New order items with Assorted Sweets Box and Eggless swap](user-guide/images/03-new-order-items.png)

6. Under **Discount & notes**, enter a **Discount (Rs., optional)** or type a percentage in **Convert % to rupees** and tap **Apply**.
   Write customer instructions (such as cake message or gift wrap) in **Special requests** and extra order notes in **Remarks**.
   Both **Special requests** and **Remarks** print on the packing slip, so leave private notes out.
7. If the customer paid an advance, go to **Payments** and tap **Add advance**.
   Enter **Amount (Rs.)**, check **Paid on** and **Method**, and tap **OK**.
   You must tap **OK** on the advance payment before saving the order.

![Advance payment row with the OK button](user-guide/images/04-new-order-advance.png)

8. Review **Totals** and tap **Save order**.
9. If kek shows **Possible duplicate order**, check the matching order listed in the box.
   Tap **Open existing order** if you already entered it, tap **Go back** to edit, or tap **Save as separate order** if it really is a second order.

## 3. Find an order and change it

1. Open **Orders**.
2. Type a name, phone number, order number, or item in **Search**.
3. Narrow the list with **Season**, **Order status**, **Due from**, **Due to**, **Payment status**, **Fulfilment**, or **Eggless only**.
   Tap **Clear** to reset all filters.

![Orders list on mobile](user-guide/images/01-mobile-orders.png)

4. Tap the order number (for example, `XMAS26-001`) to open the order, then tap **Edit**.
5. Make your changes and tap **Save changes**.

> **Editing an already packed item:** If you change or remove an item that is already packed, kek shows **Unpack edited items?**.
> Tap **Unpack & save** to return that item's stock so you can repack it after your edit.

> **Changed on another device:** If someone else edited the same order while you had it open, kek shows a red bar that says `This order was changed on another device.`.
> Tap **Reload latest version**, check the updated order, and apply your edit again.

## 4. Add a payment

1. Open the order and tap **Add payment** under **Payments**, or tap the rupee icon on the order card in **Orders**.
2. Check **Amount (Rs.)**, which fills in automatically with the remaining balance.
   Change the amount if the customer paid a partial amount or advance.
3. Choose **Paid on**, select **Method** (`UPI`, `Cash`, `Bank transfer`, or `Other`), add a **Note (optional)** if needed, and tap **Save payment**.

![Add payment dialog](user-guide/images/06-add-payment-dialog.png)

- **Record a refund:** Open **Add payment** and type a negative number (for example, `-500`) with a note such as `Refund`.
- **Fix a mistake:** Tap the pencil icon next to a payment to edit it, or tap the trash icon to delete it.

## 5. See what to make today (Prep)

1. Open **Prep** to see everything the kitchen needs to make for open, unpacked orders.
   Boxes are broken down automatically into their individual cake, sweet, and chocolate weights.
2. Use the quick date buttons at the top: **Today**, **Next 7 days**, **Whole season**, or **Reset to default**.
   You can also pick any **From date** and **To date**.
3. Read the three main numbers for each item:
   - **Needed** is the total required across all open unpacked orders in the date range (including **Overdue** orders).
   - **In stock** is what you currently have on hand in **Inventory**.
   - **To make** is how much more you still need to bake or make.
4. Watch for the amber **Overdue** column or banner.
   It shows unpacked items from orders due before your **From date** so nothing slips through.
5. Tap any underlined number (or expand **Per-day breakdown** on your phone) to see the exact orders that need that item.
6. Tap **Print** to print a clean kitchen prep sheet.

![Prep table on desktop](user-guide/images/07-prep-desktop.png)

![Prep cards on mobile](user-guide/images/08-prep-mobile.png)

## 6. Add what you made to stock (Inventory)

1. Open **Inventory** to see your **On hand** stock grouped by category.
2. **After baking or making a batch:** Tap **Log batch** at the top (or **Batch** next to an item).
   Select the **Stock item**, enter **Quantity**, check the `On hand` preview, add an optional note (for example, `Morning bake`), and tap **Log batch**.

![Inventory screen on mobile](user-guide/images/09-inventory-mobile.png)

![Log batch dialog](user-guide/images/10-log-batch-dialog.png)

3. **Fix a count (tasting, breakage, or recount):** Tap **Adjust** (at the top or next to an item).
   Enter a positive number to add or a negative number (such as `-100` or `-1`) to subtract.
   Type a short **Reason / note (required)** and tap **Save adjustment**.
4. **Cut or convert stock:** Tap **Convert** when you turn one stock item into another.
   For example, pick `Dark Fruit Rum Cake 1 kg` (`Qty: 1`) in **From item (−)** and `Dark Fruit Rum Cake 1/2 kg` (`Qty: 2`) in **To item (+)**, then tap **Convert stock**.
5. Open the **Movements** tab (or tap the history icon next to an item) to see every batch, pack, adjustment, and conversion.

## 7. Pack an order and print its slip

### Pack many orders at once (Packing)

1. Open **Packing** from the sidebar on a computer or from **More → Packing** on a phone.
2. Pick a date preset (**Today**, **Tomorrow**, **Next 7 days**, or **Whole season**) or enter a custom **From date** and **To date**.
   Overdue open orders with unpacked items always appear with an **Overdue** badge.
3. Narrow the list with **Not packed yet**, **Eggless only**, **Boxes only**, or the search box.
4. In **Cards** view, tick each item as you pack it or tap **Pack all** on an order card.
   Edited assorted boxes and custom boxes show their changes or contents right under the item name.
5. Switch to **Grid** view on a computer to see all orders and menu items side by side with **To pack** totals at the bottom, or tap **Print** for a clean packing list.
6. From **Prep → By pack**, tap any item count and choose **Open in Packing** to see only the orders that need that pack size.

### Pack a single order and print slips

1. Open the order from **Orders** or **Calendar**.
2. In the **Items** card, tick the checkbox next to each item as you pack it.
   Or tap **Pack all** to pack every remaining item at once.
   Packing deducts those items from **Inventory** and moves the order status to **Packed** when every line is ticked.
3. If you packed an item before logging the batch in **Inventory**, kek shows a yellow warning: **Stock went negative after packing**.
   You can keep working and log the batch in **Inventory** when you are ready.

![Order detail screen with packing and WhatsApp buttons](user-guide/images/05-order-detail-actions.png)

4. **Print one packing slip:** Tap **Print slip** on the order page, then print from your browser.
5. **Print all slips for a day:** On **Orders** or **Calendar**, tap **Print day slips**.
   Pick the **Due date**, choose whether to **Include packed orders** or **Include completed orders**, and tap **Open print view**.

## 8. Hand over an order

1. Open the order when the customer arrives or the rider picks it up.
2. If there is still a balance due, tap **Add payment** to record the payment.
3. Tap **Mark completed**.
   - If all items are already packed, tap **Mark completed** in the popup.
   - If some items are still unpacked, kek lists them and lets you tap **Pack remaining & complete** to pack and complete the order in one step.
4. **Send the summary on WhatsApp:**
   - Tap **Copy for WhatsApp** to copy the formatted bill and payment summary, then paste it into WhatsApp.
   - If your browser blocks automatic copying, kek opens **Copy WhatsApp summary** with the text already selected so you can copy it by hand and tap **Done**.
   - If the customer has a phone number saved, tap **Open in WhatsApp** to open their chat with the message ready to send.

## 9. Use the calendar

1. Open **Calendar** to see orders by due date and time.
   On a phone, kek starts in **List** view.
   On a computer, kek starts in **Month** view.
2. Switch views with **Month**, **Week**, **Day**, and **List**.
   Move between dates with the left and right arrows or tap **Today**.
3. Check the colors and markers on each order:
   - **Blue:** Confirmed
   - **Amber:** Packed
   - **Green:** Completed
   - **Grey (crossed out):** Cancelled
   - **Eggless** badge: Order includes at least one eggless item.
   - **Due** badge: Order still has an unpaid balance.
4. Tick **Show cancelled** at the top if you want to see cancelled orders on the calendar.
5. Tap any order on the calendar to open its full details.

![Calendar month view on desktop](user-guide/images/11-calendar-desktop.png)

## 10. Cancel an order

1. Open the order and tap **Cancel order**.
2. If the order already has packed items, kek asks **Return packed items to stock?**:
   - Leave it **ticked** if the items are still fresh and can be used for other orders.
     This puts them back into **Inventory** and marks them unpacked.
   - **Untick** it if the items were already opened, damaged, or cannot be reused.
     This keeps them deducted from **Inventory**.
3. Tap **Cancel order** to confirm.
   Cancelled orders stay in your history but are hidden from **Prep** and **Calendar** by default.
4. **Restore a cancelled order:** Open the cancelled order and tap **Restore**.

> Use **Cancel order** instead of **Delete** so you keep a record of the order and any payments.

## 11. See who still owes money (Reports)

1. Open **Reports**.
   By default, it shows the active season.
   You can change **Season**, **Due from**, or **Due to**, or tap **Reset**.
2. Check the summary cards at the top:
   - **Billed:** Total value of all non-cancelled orders.
   - **Collected:** Total net payments received.
   - **Outstanding:** Total unpaid balance still owed by customers.
   - **Payments on cancelled:** Money still held on cancelled orders that may need a refund.
3. Scroll down to **Outstanding balances** to see every order with money still due.
4. Tap **Open order** (or **Open** on desktop) to record a payment.
   Or tap **Copy for WhatsApp** (or **WhatsApp** on desktop), open the customer's WhatsApp chat, paste the message, and tap **Send**.

![Outstanding balances in Reports on mobile](user-guide/images/12-reports-mobile.png)

## 12. Something looks wrong

### Stock is below zero (red number in Inventory or Prep)

- You packed an order before logging that batch in **Inventory**.
- **Prep** treats negative stock as `0` for **To make**.
- Open **Inventory** and tap **Log batch** once you know how much you made.

### "Restoring backup…" yellow banner at the top

- A backup is being restored on the server.
- Wait a few seconds and do not enter new orders.
- The page reloads automatically when it finishes.

### "This order was changed on another device."

- Someone else saved a change to the same order while it was open on your screen.
- Tap **Reload latest version**, check the order, and make your change again.

### "Possible duplicate order" popup

- Another order exists for the same customer on the same due date, or with the same items in the last 3 days.
- Tap **Open existing order** if it is a duplicate, or tap **Save as separate order** if both orders are real.

### "Press OK on the advance payment, or remove it"

- You tapped **Add advance** on a new order without tapping **OK** on the payment box.
- Tap **OK** to confirm the advance, or tap **Remove** if there is no advance, then tap **Save order**.

### App will not load

- Open the **Tailscale** app on your phone and make sure it is switched on and connected.
- If Tailscale is on and kek still will not load, message Rahul to check `servo1`.
