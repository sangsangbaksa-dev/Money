# Freelancer CRM: Setup Guide

Takes about 15 minutes. You only do this once.

> Buyer-facing guide. Ship it as a PDF together with the files in `notion-import/`, or turn the finished workspace into a public Notion template link (see the note at the bottom).

## 1. Import the page and databases

1. In Notion, open the sidebar and click **Import**, then choose **Text & Markdown**. Select `Freelancer CRM.md`.
2. Open the new **Freelancer CRM** page. Click **Import** again, choose **CSV**, and import `Clients.csv`, `Projects.csv`, `Invoices.csv` and `Interactions.csv` one at a time.
3. Drag the four new databases onto the Freelancer CRM page, under the **Databases** heading.

## 2. Fix property types

CSV import turns most columns into text. Change these (click the column name > Edit property > Type):

**Clients**
| Property | Type | Options |
|---|---|---|
| Status | Select | Lead, Proposal sent, Active, Past client, Not a fit |
| Email | Email | |
| Source | Select | Referral, Instagram, LinkedIn, Cold email, Upwork, Website, Other |
| Service | Multi-select | your services |
| First contact, Next follow-up | Date | |
| Rate type | Select | Hourly, Project, Retainer |

**Projects**
| Property | Type | Options |
|---|---|---|
| Client | Relation | to Clients (show on Clients as "Projects") |
| Status | Status | Not started, In progress, Waiting on client, Done |
| Start date, Due date | Date | |
| Fee, Hours estimate, Hours logged | Number | Fee as currency |
| Priority | Select | High, Medium, Low |

**Invoices**
| Property | Type | Options |
|---|---|---|
| Client | Relation | to Clients (show on Clients as "Invoices") |
| Project | Relation | to Projects |
| Amount | Number (currency) | |
| Issued, Due, Paid on | Date | |
| Status | Select | Draft, Sent, Paid, Overdue |
| Method | Select | Bank transfer, PayPal, Stripe, Card, Other |

**Interactions**
| Property | Type | Options |
|---|---|---|
| Client | Relation | to Clients (show on Clients as "Interactions") |
| Date | Date | |
| Type | Select | Call, Video call, Email, DM, Meeting |

When you switch Client to a Relation, Notion matches the existing text to client names. Check the sample rows linked correctly.

## 3. Add formulas and rollups

Copy these into new Formula properties (Notion formulas 2.0).

**Projects > Days left**
```
if(empty(prop("Due date")), "", if(prop("Status") == "Done", "Done", format(dateBetween(prop("Due date"), now(), "days")) + " days"))
```

**Projects > Progress** (hours used vs estimate)
```
if(prop("Hours estimate") > 0, min(prop("Hours logged") / prop("Hours estimate"), 1), 0)
```
Set the number format to "Percent" and show as a bar.

**Projects > Effective hourly rate**
```
if(prop("Hours logged") > 0, round(prop("Fee") / prop("Hours logged")), 0)
```

**Invoices > Days overdue**
```
if(prop("Status") == "Paid" or empty(prop("Due")), 0, max(dateBetween(now(), prop("Due"), "days"), 0))
```

**Clients > Follow-up flag**
```
if(empty(prop("Next follow-up")), "", if(prop("Next follow-up") <= now(), "Due", "Scheduled"))
```

**Clients > Total billed** (Rollup): Relation `Invoices`, property `Amount`, calculate `Sum`.

**Clients > Total paid** (Formula)
```
prop("Invoices").filter(current.prop("Status") == "Paid").map(current.prop("Amount")).sum()
```

## 4. Build the views on the home page

Replace each grey quote block on the Freelancer CRM page with a **linked view** (type `/linked`, pick the database) and set the filter and sort written in the quote. Then delete the quote.

## 5. Clear the samples

Delete the "Sample Client" rows when you're ready. The relations and formulas stay.

---

**Seller note (not for buyers):** after building this once in your own workspace, use Share > Publish > "Allow duplicate as template" and give buyers that link plus this guide. Buyers get the finished version in one click; the CSV files stay as a backup for anyone who prefers to build it themselves.
