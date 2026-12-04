# BesideShop — Product Requirements Document (PRD)

**Document Version:** 1.0  
**Product Name:** BesideShop  
**Status:** Approved for Implementation  
**Confidentiality:** Internal / Engineering Architecture

---

## Executive Summary & Vision

**BesideShop** is a digital global procurement, custom manufacturing, and end-to-end supply chain operating platform. It bridges businesses (consumer brands, corporate organizations, hospitality, and retail chains) and individuals (creators, boutique owners, and personal shoppers) with vetted international manufacturers, handling end-to-end sourcing, production coordination, freight/customs clearing, and doorstep fulfillment through a centralized quote-to-order pipeline.

### Core Value Pillars
1. **Zero Factory Friction:** Eliminates the operational complexity of sourcing foreign suppliers, negotiating minimum order quantities (MOQs), and navigating language barriers.
2. **Consolidated All-Inclusive Quoting:** Delivers transparent, landed-cost quotes itemizing factory manufacturing, setup/tooling, international air/sea freight, port clearance, and local doorstep delivery.
3. **Structured Dual-Track Workspaces:** Clean separation between frictionless individual accounts and verified corporate entities (with mandatory CAC/TIN validation).
4. **Transparent Milestones & Contextual Comms:** In-app order progress tracking, photo/inspection proof uploads, and categorized order messaging that eliminates scattered chat threads.

---

## 1. System Architecture Overview

BesideShop is organized as a multi-tier, modular cloud system connecting client web applications, back-office operations, and international logistics.

```mermaid
flowchart TD
    subgraph ClientLayer["Client Layer (Web & Mobile)"]
        A1["Individual Account Workspace"]
        A2["Business Account Workspace"]
    end

    subgraph AppGateway["API & Authentication Gateway"]
        B1["Passwordless 6-Digit OTP Auth"]
        B2["Role-Based Access Control (RBAC)"]
        B3["Secure HttpOnly Session Store"]
    end

    subgraph CoreServices["BesideShop Core Services"]
        C1["KYB Verification Engine (CAC & TIN)"]
        C2["3-Step Sourcing RFQ Engine"]
        C3["Quoting & Comparison Service"]
        C4["Hybrid Payment & Settlement Engine"]
        C5["Supply Chain Milestone Tracker"]
        C6["In-App Contextual Messaging Service"]
    end

    subgraph OperationsPortal["Operations & Admin Desk"]
        D1["RFQ Sourcing & Supplier Desk"]
        D2["Multi-Tier Quote Builder"]
        D3["Payment Proof Audit Queue"]
        D4["Logistics & Milestone Dispatcher"]
    end

    subgraph ExternalEcosystem["External Integrations"]
        E1["Vetted Global Factory Network"]
        E2["Air & Sea Freight Carriers"]
        E3["Port Customs & Clearing Agents"]
        E4["Instant Virtual Accounts (Paystack / Monnify)"]
        E5["Object Storage (S3 / R2 / Cloud Storage)"]
    end

    ClientLayer --> AppGateway
    AppGateway --> CoreServices
    CoreServices <--> OperationsPortal
    CoreServices --> ExternalEcosystem
    OperationsPortal --> ExternalEcosystem
```

---

## 2. Post-Login UI & Information Architecture (Personal vs. Business)

BesideShop implements a clean, productivity-focused application shell with dedicated interface states tailored for Personal and Business profiles.

```mermaid
flowchart TD
    Login["User Authenticates via Email OTP"] --> WorkspaceCheck{"Active Workspace Type"}

    WorkspaceCheck -- "Personal Profile (INDIVIDUAL)" --> PersonalUI["Personal Workspace UI"]
    WorkspaceCheck -- "Business Workspace (BUSINESS)" --> BusinessUI["Business Workspace UI"]

    subgraph PersonalUIStructure["Personal Profile Interface"]
        PersonalUI --> P_Sidebar["Sidebar: Dashboard, Requests, Orders, Messages"]
        PersonalUI --> P_Dash["Dashboard: Immediate '+ Start a request' Access"]
        PersonalUI --> P_Gate["No Compliance Blocker — Immediate Sourcing"]
        PersonalUI --> P_Bill["Invoices Billed to Individual Name"]
    end

    subgraph BusinessUIStructure["Business Workspace Interface"]
        BusinessUI --> B_Sidebar["Sidebar: Dashboard, Requests, Orders, Messages + Verification"]
        BusinessUI --> B_Dash["Dashboard: Prominent Business Verification Alert Card"]
        BusinessUI --> B_KYBCheck{"KYB Verification Status"}
        B_KYBCheck -- "Not Started / In Review" --> B_Block["'+ Start a request' Locked with Blocker Card"]
        B_KYBCheck -- "Approved" --> B_Active["Full Corporate Sourcing Unlocked"]
        BusinessUI --> B_Bill["Formal B2B Invoices with RC/CAC No. & TIN"]
    end
```

### 2.1 The Global Shell Layout (`app-shell`)
* **Left Sidebar (Desktop):**
  * Brand: BesideShop logo with `CUSTOMER PORTAL` eyebrow tag.
  * Active Workspace Switcher Card: Avatar badge, active entity name, type indicator (`Personal account` vs. `Business account`), and switcher chevron dropdown.
  * Primary Action: Full-width dark button `+ New request`.
  * Navigation Links:
    * `Dashboard` (Grid icon)
    * `Requests` (Clipboard icon, with active count badge)
    * `Orders` (Package icon)
    * `Messages` (Speech bubble icon)
    * `Verification` (Shield icon — *exclusively rendered on Business accounts*)
  * Bottom Footer: User initials avatar, full name, email address, and sign-out action.
* **Top Header:** Clean search bar and notification bell popover.
* **Mobile View:** Sticky top header with brand and profile avatar trigger, plus a bottom navigation bar (`[Dashboard | Requests | Orders | Messages | Profile]`).

---

## 3. Dual-Track Onboarding & KYB Compliance Lifecycle

BesideShop accommodates two distinct customer segments with tailored compliance gates:

```mermaid
stateDiagram-v2
    [*] --> EmailAuth : User enters email
    EmailAuth --> OTPVerify : 6-digit verification code sent
    OTPVerify --> SelectType : Session authenticated
    
    state SelectType {
        [*] --> Choose
        Choose --> IndividualTrack : Select 'Individual'
        Choose --> BusinessTrack : Select 'Business'
    }

    state IndividualTrack {
        [*] --> EnterPersonalDetails : Full Name, Phone, State/Region
        EnterPersonalDetails --> PersonalActive : Profile Ready
        PersonalActive --> [*]
    }

    state BusinessTrack {
        [*] --> EnterCompanyDetails : Business Name, Legal Name, Address
        EnterCompanyDetails --> UploadCAC : Upload CAC Certificate
        UploadCAC --> EnterTIN : Provide Registered Tax ID (TIN)
        EnterTIN --> SubmittedForReview : Submit for Admin Audit
        SubmittedForReview --> UnderReview : Operations Verification
        UnderReview --> Approved : Compliance Verified
        UnderReview --> Rejected : Needs Correction
        Rejected --> UploadCAC : Resubmit Corrected Details
        Approved --> [*]
    }

    PersonalActive --> ReadyToSource : Submit RFQ Immediately
    Approved --> ReadyToSource : Submit Corporate RFQ
```

### 3.1 Individual Onboarding (`INDIVIDUAL`)
* **Objective:** Frictionless activation under 30 seconds.
* **Fields:** Full Name, Email, Phone Number, Country, and State/Region.
* **Validation:** Email verification via 6-digit OTP. Zero upfront documentation required.

### 3.2 Business Onboarding & KYB Verification (`BUSINESS`)
* **Objective:** High-trust corporate verification for trade compliance, customs documentation, and formal invoicing.
* **Requirements:**
  1. **Legal Business Name & Trading Name (DBA)**.
  2. **Corporate Affairs Commission (CAC) Registration Certificate:** Upload file (PDF, PNG, JPG under 5MB).
  3. **Tax Identification Number (TIN):** Official corporate tax identification number.
* **Verification States:**
  * `NOT_STARTED`: Yellow dashboard banner prompting submission; request creation disabled.
  * `SUBMITTED`: Blue info banner stating: *"BesideShop is checking your CAC Certificate and TIN."*
  * `APPROVED`: Verified badge granted; full corporate procurement privileges enabled.
  * `REJECTED`: Alert card providing administrative feedback and a one-click resubmission form.

---

## 4. The 3-Step Sourcing RFQ Engine

The sourcing request engine uses a guided 3-step wizard that ensures clients provide complete manufacturing specifications without requiring prior supply chain expertise.

```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer (Personal / Business)
    participant Wizard as 3-Step RFQ Wizard
    participant API as BesideShop Core API
    participant Desk as Sourcing Operations Desk
    participant Suppliers as Global Factory Network

    Client->>Wizard: Step 1: Enters Products, Quantities, Units & Specs
    Note over Wizard: Supports '+ Add another item' for multi-product carts
    Client->>Wizard: Step 2: Enters Currency, Delivery Address, Needed-by Date & Attachments
    Note over Wizard: Drag & drop up to 20 files (<= 10MB each)
    Client->>Wizard: Step 3: Reviews summary cards & reads 'What Happens Next'
    Client->>Wizard: Clicks 'Place request'
    Wizard->>API: POST /api/v1/requests (Payload: items, destination, assets)
    API-->>Client: Request Created (#BS-REQ-XXXX)
    API->>Desk: New Sourcing Ticket Dispatched (Status: SUBMITTED)
    Desk->>Suppliers: Solicits pricing, MOQs, and lead times
    Suppliers-->>Desk: Factory quotations & logistics costs returned
    Desk->>API: Formulates & Publishes Multi-Option Quote (Status: SENT)
    API-->>Client: Notification: 'Your quote is ready for review'
```

### Step 1: Products or Materials
* **Item Description (`What is it?`):** Free-form plain description (e.g., *"250 ml amber glass skincare bottles with pump lids"*).
* **Two-Column Input Row:**
  * `Quantity`: Numeric spinner input.
  * `Unit (optional)`: Text input with suggested examples (`pieces`, `cartons`, `kg`, `sets`).
* **Specifications (optional):** Measurements, Pantone color codes, material thickness/gsm, custom embossing, and packaging finishes.
* **Multi-Item Entry:** `+ Add another item` button allows stacking multiple items in a single RFQ.

### Step 2: Delivery & Supporting Files
* **Quote Currency:** Dropdown locked to `NGN` or `USD` (*"Your final quote will use this currency"*).
* **Delivery Location:** Text field capturing Street Address, City, State/Province, and Country.
* **Needed by (optional):** Calendar date picker (`mm / dd / yyyy`) or marked as *Flexible*.
* **Anything else? (optional):** Textarea for budget constraints, factory origin preferences (e.g., China, Turkey, India), or prior supplier experience.
* **Asset Upload Dropzone:** Dashed drag-and-drop container accepting vector designs (`.ai`, `.eps`, `.pdf`), 3D renders, and competitor photos up to 10MB per file (up to 20 files total).

### Step 3: Review & Submit
* **Grouped Review Cards:** Segmented preview cards for `Products` and `Delivery & attachments`, each featuring a direct `Edit` shortcut.
* **Reassurance Banner:** Pale green callout with monospace header `WHAT HAPPENS NEXT`:
  > *"A BesideShop team member reviews your request, sources suitable options, and sends you one clear quote."*
* **Submission Action:** `Place request →` triggers instant ticket creation and directs the user to their request timeline.

---


### 4.1 The Request Detail View & 10-Step Operational Lifecycle

Following request submission, the user is navigated to their active request detail page (`/app/requests/:id`). This screen acts as the customer's permanent real-time command center.

```mermaid
flowchart TD
    subgraph Row1["Phase 1: Sourcing, Quoting & Payment Initiation"]
        S1["Step 1: Request Placed"] --> S2["Step 2: Sourcing started"]
        S2 --> S3["Step 3: Quote Sent"]
        S3 --> S4["Step 4: Quote Accepted"]
        S4 --> S5["Step 5: Payment in review"]
    end

    subgraph Row2["Phase 2: Settlement, Production & Doorstep Fulfillment"]
        S5 --> S6["Step 6: Payment confirmed"]
        S6 --> S7["Step 7: Products Purchased"]
        S7 --> S8["Step 8: Awaiting Shipment"]
        S8 --> S9["Step 9: Product Ready for Delivery"]
        S9 --> S10["Step 10: Delivered"]
    end
```

#### Screen Layout & Components:
1. **Header & Context:**
   * Back button: `← All requests`.
   * Action button: `Message BesideShop` (opens in-app inquiry drawer).
   * Eyebrow: `PROCUREMENT REQUEST` (monospace accent).
   * Reference Number: `BS-100028` (auto-incrementing ticket ID).
   * Metadata: Subtitle indicating submission timestamp and user's full name.
   * Status Pill: `● Request Placed` (changes dynamically with timeline progression).
2. **Timeline Card ('Where things stand'):**
   * Two rows of 5 connected circular milestone steps tracking the complete procurement journey from intake to doorstep.
3. **Two-Column Lower Workspace:**
   * **Left Column:**
     * **Requested Items Card:** Lists each item with a sequential badge (`01`, `02`), item description, and units count.
     * **Attachments Card:** Displays uploaded vector files, images, and mockups with individual file size and download buttons.
   * **Right Column:**
     * **Request Details Card:** Delivery destination, needed-by date, and last updated timestamp.
     * **Human-Led Sourcing Reassurance Card:** Highlighting personalized procurement: *"A BesideShop team member reads your request and handles supplier communication for you."*


## 5. Quoting Engine & Multi-Option Decisioning

BesideShop avoids rigid take-it-or-leave-it proposals by empowering the sourcing desk to deliver **competing options** inside a single quote.

```mermaid
flowchart TD
    Start["Sourcing Desk Receives Factory Data"] --> DraftQuote["Draft Consolidated Quote"]
    DraftQuote --> PublishQuote["Publish Multi-Option Offer"]

    subgraph MultiOptions["Customer Competing Options"]
        OptA["Option A: Air Cargo Express<br/>(10-14 Days • Fast Transit)"]
        OptB["Option B: Sea Freight Economy<br/>(35-45 Days • Lowest Unit Freight)"]
        OptC["Option C: Higher Volume Tier<br/>(Bulk Run • 20% Discount)"]
    end

    PublishQuote --> MultiOptions
    MultiOptions --> CustomerReview["Client Review & Comparison"]

    CustomerReview --> Choice{"Client Decision"}
    Choice -- "Accept Option" --> OrderCreated["Convert to Order & Issue Payment Docs"]
    Choice -- "Request Revision" --> ReviseQuote["Send Guidance Feedback to Sourcing Desk"]
    Choice -- "Decline Offer" --> ClosedQuote["Quote Closed / Analytics Logged"]

    ReviseQuote --> DraftQuote
    OrderCreated --> Complete["Proceed to Payment & Production"]
```

### 5.1 Multi-Option Structure
* **Rule:** *"Choose one complete offer. Accepting an option closes the others."*
* **Option Attributes:**
  * Option Title (e.g., *Option 1: Air Cargo Express* vs. *Option 2: Sea Freight Economy*).
  * Unit Price & Minimum Order Quantity (MOQ).
  * Production Setup / Tooling Fee (if applicable).
  * Freight & Customs Clearing Fee.
  * BesideShop Procurement Service Fee.
  * Estimated Production Lead Time & Shipping Transit Days.
  * Quote Expiration Countdown Timer (defaults to 7–14 days).

### 5.2 Customer Action Outcomes
1. **Accept & Create Order:** Formulates the binding commercial order and transitions to payment instructions. No automatic card charge occurs.
2. **Send Change Request:** Opens a guidance modal allowing the customer to specify changes (*"What should we change? Give the team clear guidance for the next revision"*).
3. **Decline Quote:** Closes the quote with feedback for analytics.

---

## 6. Payment Processing & Hybrid Settlement

BesideShop provides a dual-rail payment engine optimized for emerging market procurement:

```mermaid
flowchart TD
    OrderInit["Order Created (#BS-ORD-XXXX)"] --> PaymentChoice{"Order Value & Payment Method"}

    PaymentChoice -- "Standard Orders (<= ₦2M)" --> AutoRail["Instant Dynamic Virtual Account"]
    AutoRail --> TransferNGN["Customer Transfers NGN via Mobile Banking"]
    TransferNGN --> WebhookListen["Payment Gateway Webhook (Paystack / Monnify)"]
    WebhookListen --> InstantConfirm["Instant Order Confirmation (Zero Admin Delay)"]

    PaymentChoice -- "High-Value B2B / FX Wire (> ₦2M or USD)" --> ManualRail["Dedicated Corporate Bank Account Details"]
    ManualRail --> WireExecute["Client Completes Bank Wire / Domiciliary Transfer"]
    WireExecute --> UploadPOP["Client Uploads Proof of Payment (Receipt <= 5MB)"]
    UploadPOP --> AdminAudit["Admin Audit Queue (Status: PENDING_REVIEW)"]
    AdminAudit --> ValidateFunds{"Funds Cleared in Account?"}
    ValidateFunds -- Yes --> ManualConfirm["Admin Confirms Payment (Status: CONFIRMED)"]
    ValidateFunds -- No --> RequestProof["Request Valid Bank Reference"]

    InstantConfirm --> IssueDocs["Generate Official Commercial Invoice & Payment Receipt"]
    ManualConfirm --> IssueDocs
    IssueDocs --> ProductionDispatch["Trigger Factory Production & Sourcing"]
```

### 6.1 Payment Rails Specification
1. **Instant Virtual Accounts (Automated Settlement):**
   * Generates a dedicated virtual account number per order via integrated payment gateways (Paystack / Monnify).
   * Automatically confirmed via secure webhooks upon receipt of funds.
2. **Corporate Wire & Proof of Payment (Manual Reconciliation):**
   * Displays full corporate banking credentials: Bank Name, Account Name, Account Number, SWIFT/BIC, IBAN, Sort Code, and Currency.
   * Client submits receipt via modal: Amount Transferred, Transfer Date, Bank Reference Number, and Receipt Attachment under 5MB.
   * Operations team verifies incoming funds and marks as `CONFIRMED`.

---

## 7. Supply Chain Tracking & Order Milestones

Following payment confirmation, BesideShop eliminates buyer anxiety through an interactive, visual milestone pipeline.

```mermaid
flowchart LR
    M1["1. Sampling & Proofing"] --> M2["2. Mass Production"]
    M2 --> M3["3. Quality Inspection (QA)"]
    M3 --> M4["4. International Freight"]
    M4 --> M5["5. Port Customs Clearing"]
    M5 --> M6["6. Doorstep Last-Mile Delivery"]
```

| Milestone Stage | Real-World Operational Event | Customer Deliverable / Visual Evidence |
| :--- | :--- | :--- |
| **1. Sampling & Proofing** | Factory creates physical pre-production prototype. | High-resolution photos & video clips uploaded for customer sign-off. |
| **2. Mass Production** | Factory runs bulk manufacturing run. | Progress completion bar (%) with factory floor snapshots. |
| **3. Quality Assurance (QA)** | BesideShop inspectors examine physical goods. | Inspection report covering dimensions, weight, stress tests, and packaging. |
| **4. International Freight** | Cargo boarded onto aircraft or container vessel. | Vessel/flight tracking number, port of departure, and estimated transit days. |
| **5. Customs Clearing** | Cargo lands at destination port of entry. | Status badge: *At Port of Entry* $ightarrow$ *Customs Duties Settled* $ightarrow$ *Cleared*. |
| **6. Doorstep Delivery** | Local logistics partner receives shipment. | Dispatch courier contact, delivery pin confirmation, and digital signature. |

### 7.1 Contextual In-App Order Messaging
Every order contains an embedded communication thread categorized by operational topic:
* Categories: `General Inquiry`, `Production Delay`, `Price Adjustment`, `Shipping & Delivery`.
* Direct real-time connection to the assigned BesideShop procurement manager.

---

## 8. Pricing & Service Fee Model

BesideShop adopts a transparent, volume-based procurement fee structure in Nigerian Naira (NGN) based on the **Total Product Value (TPV)** of the order.

$$\text{Total Landed Cost} = \text{Product Value} + \text{BesideShop Service Fee} + \text{Freight} + \text{Customs} + \text{Local Delivery}$$

| Total Product Value (NGN) | BesideShop Service Fee (NGN) | Effective Fee Rate (%) |
| :--- | :--- | :--- |
| **₦10,000 – ₦100,000** | ₦10,000 | 10.0% – 100% (Base minimum) |
| **₦100,001 – ₦1,000,000** | ₦25,000 | 2.5% – 25.0% |
| **₦1,000,001 – ₦3,000,000** | ₦50,000 | 1.67% – 5.0% |
| **₦3,000,001 – ₦5,000,000** | ₦100,000 | 2.0% – 3.3% |
| **₦5,000,001 – ₦10,000,000** | ₦150,000 | 1.5% – 3.0% |
| **₦10,000,001 – ₦50,000,000** | ₦200,000 | 0.4% – 2.0% |
| **₦50,000,001 – ₦100,000,000** | ₦250,000 | 0.25% – 0.5% |
| **₦100,000,001 – ₦150,000,000** | ₦300,000 | 0.2% – 0.3% |
| **₦150,000,001 – ₦250,000,000** | ₦350,000 – ₦400,000 | 0.16% – 0.23% |
| **> ₦250,000,000** | Custom Enterprise Retainer / 0.15% | Enterprise Terms |

---

## 9. Relational Database Architecture (Core ERD)

BesideShop is backed by a relational schema built for multi-tenancy, auditability, and quote versioning.

```mermaid
erDiagram
    USERS ||--o{ ORGANIZATIONS : owns_or_belongs
    USERS ||--o{ RFQS : submits
    ORGANIZATIONS ||--o{ RFQS : submits_corporate
    RFQS ||--|{ RFQ_ITEMS : contains
    RFQS ||--o{ RFQ_ATTACHMENTS : includes
    RFQS ||--o{ QUOTES : generates
    QUOTES ||--|{ QUOTE_OPTIONS : offers
    QUOTE_OPTIONS ||--o{ ORDERS : converts_to
    ORDERS ||--o{ PAYMENTS : funded_by
    ORDERS ||--o{ ORDER_MILESTONES : tracks
    ORDERS ||--o{ SHIPMENTS : fulfilled_via
    ORDERS ||--o{ ORDER_MESSAGES : records

    USERS {
        uuid id PK
        string email
        string full_name
        string phone_number
        string account_type
        boolean is_verified
        timestamp created_at
    }

    ORGANIZATIONS {
        uuid id PK
        uuid owner_user_id FK
        string legal_name
        string trading_name
        string registration_number
        string tax_id
        string cac_document_url
        string kyb_status
        timestamp verified_at
    }

    RFQS {
        uuid id PK
        string rfq_number
        uuid user_id FK
        uuid organization_id FK
        string quote_currency
        string delivery_location
        date needed_by
        text notes
        string status
        timestamp created_at
    }

    RFQ_ITEMS {
        uuid id PK
        uuid rfq_id FK
        text description
        integer quantity
        string unit
        text specifications
    }

    QUOTES {
        uuid id PK
        string quote_number
        uuid rfq_id FK
        string status
        timestamp valid_until
        uuid created_by_admin_id FK
    }

    QUOTE_OPTIONS {
        uuid id PK
        uuid quote_id FK
        string title
        decimal unit_price
        decimal tooling_fee
        decimal freight_cost
        decimal customs_duty
        decimal service_fee
        decimal total_amount
        integer lead_time_days
        boolean is_selected
    }

    ORDERS {
        uuid id PK
        string order_number
        uuid quote_id FK
        uuid selected_option_id FK
        decimal total_amount
        decimal amount_paid
        string status
        timestamp confirmed_at
    }

    PAYMENTS {
        uuid id PK
        uuid order_id FK
        string payment_method
        decimal amount
        string currency
        string status
        string bank_reference
        string receipt_url
        timestamp confirmed_at
    }

    ORDER_MILESTONES {
        uuid id PK
        uuid order_id FK
        string stage
        string title
        text description
        json media_urls
        string status
        timestamp completed_at
    }
```

---

## 10. Technical Stack & Engineering Specifications

* **Frontend:** Next.js 14+ (App Router), TypeScript, Tailwind CSS, Lucide Icons, TanStack Query.
* **Backend:** Node.js (TypeScript) / Next.js Server Actions & API Routes, Zod schema validation.
* **Database & ORM:** PostgreSQL with Prisma ORM (or Supabase Postgres with Row-Level Security).
* **Storage:** Cloudflare R2 / AWS S3 for secure file uploads (CAC documents, artwork files, payment receipts).
* **Payment Rails:** Paystack / Monnify (Instant Dynamic Virtual Accounts for NGN) + Corporate Bank Wire manual reconciliation.
* **Email & SMS:** Resend for passwordless 6-digit OTP delivery; Termii for automated WhatsApp/SMS dispatch notifications.
