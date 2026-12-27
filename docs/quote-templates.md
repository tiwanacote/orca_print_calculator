# Quote designs

A design is one HTML file that decides how a printed quote looks. The plugin ships three (Classic, Modern, Compact) and takes your own.

## Make your own

1. In **Settings › Quote sheet**, pick the design closest to what you want and press **Download HTML**. The file goes to the exports folder, with its path in the message.
2. Edit it in any text editor, or give it to an AI assistant and describe the look you want. The comment at the top of the file lists every value a design can use, so the file is all the assistant needs.
3. Press **Upload HTML**. The design is added to the list and put in use. The message says if something was removed or if a name is misspelled.

You can keep 20 designs of up to 1 MB each. The one selected in Settings is the default. A single quote can use another one: open it with **Print quote** and change **Design** in **This quote**.

## Values

`{{name}}` prints a value. The values of the whole quote:

| Name | What it prints |
|---|---|
| `shop`, `taxId`, `phone`, `email`, `website`, `address` | Your details from Settings |
| `contact` | The same details as a list of ready lines: `{{#contact}}<p>{{.}}</p>{{/contact}}` |
| `logo` | Your logo, for `<img src="{{logo}}">` |
| `accent` | Your accent colour, such as `#00675B` |
| `heading` | "Quote #0042", in the language of the plugin |
| `date`, `validUntil` | Dates, written for that language |
| `customer`, `title`, `quantity`, `note` | From the quote |
| `subtotal`, `shipping`, `discountNote`, `total` | Amounts with their currency |
| `taxName`, `tax` | The tax added for the customer: its name with the rate, such as "IVA 21%", and its amount. Empty with no tax, and when your prices include it |
| `taxNote` | "IVA 21% included: $3,471.07", when your prices already include the tax. Empty otherwise |
| `payment`, `footer`, `made` | Payment terms, footer note, "Made with Orca Print Calculator" |
| `lang` | The language code, for `<html lang="{{lang}}">` |

`{{#rows}} … {{/rows}}` repeats once per row. Inside it: `label`, `qty`, `unit`, `amount`, `material`, `color`, `photo`. A quote has one row per product or loose part, with every value; what a product is made of is never in it. `photo` is the photo the user picked or, by default, a square drawing of the pieces with a see-through background. A quote saved before products existed has a single row in a summary, and one row per plate, without `qty` and `unit`, when itemized.

`{{labels.name}}` prints a caption in the language of the plugin: `for`, `date`, `validUntil`, `item`, `qty`, `unitPrice`, `amount`, `material`, `color`, `subtotal`, `shipping`, `total`, `payment`.

`total` contains the tax. A design should show it, or the subtotal and the total do not add up for the customer:

```html
{{#tax}}<p>{{taxName}} {{tax}}</p>{{/tax}}
<p>{{labels.total}} {{total}}</p>
{{#taxNote}}<p>{{taxNote}}</p>{{/taxNote}}
```

Costs, fees, margin, weights and print times have no name: a design cannot show them to a customer.

## Conditions

```html
{{#note}}<p>{{note}}</p>{{/note}}      only when there is a note
{{^logo}}<h1>{{shop}}</h1>{{/logo}}    only when there is no logo
{{#itemized}} … {{/itemized}}          only on an itemized quote
{{! a comment, never printed }}
```

## Texts of your own

```html
<p>Warranty: {{field:Warranty|30 days against printing defects}}</p>
```

A box named "Warranty" appears in Settings, for every quote, and in **This quote**, for one quote. The text after `|` is what it starts with. A design can have 30 of them.

## What a design cannot do

- Run code. Scripts, event attributes such as `onclick`, forms and frames are removed.
- Load anything from the internet or link to it. Put images and fonts inside the file as `data:` URIs.
- Change the app around it. Its styles apply to the sheet only, and the app's styles do not reach it.

## Printing

- The sheet is 720 px wide on screen. On paper it takes the width of the page.
- `@page { margin: 14mm }` sets the paper margins. `@media print { … }` holds rules for paper only.
- `break-inside: avoid` on a row keeps it from splitting between pages. A `<thead>` repeats at the top of each page.
- `white-space: pre-line` keeps the line breaks of an address, a note or the payment terms.
- For coloured backgrounds, add `print-color-adjust: exact`.

## Example

```html
<!doctype html>
<html lang="{{lang}}">
<head>
<style>
  body { font: 11pt/1.5 Georgia, serif; padding: 32px; }
  h1 { color: {{accent}}; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 8px 0; border-bottom: 1px solid #ddd; }
  tr { break-inside: avoid; }
  .total { font-size: 20pt; text-align: right; }
</style>
</head>
<body>
  <h1>{{shop}}</h1>
  <p>{{heading}} · {{date}}</p>
  {{#customer}}<p>{{labels.for}} {{customer}}</p>{{/customer}}
  <table>
    {{#rows}}
    <tr>
      <td>{{#photo}}<img src="{{photo}}" width="80" alt=""> {{/photo}}{{label}} {{material}} {{color}}</td>
      <td align="right">{{amount}}</td>
    </tr>
    {{/rows}}
  </table>
  <p class="total">{{labels.total}} {{total}}</p>
  <p>{{field:Warranty|30 days against printing defects}}</p>
</body>
</html>
```
