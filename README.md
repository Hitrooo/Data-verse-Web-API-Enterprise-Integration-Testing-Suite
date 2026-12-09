# Dataverse Web API & Enterprise Integration Testing Suite

An automated API and enterprise integration testing suite built with **Postman**, **Newman CLI**, and **JavaScript** to validate **Microsoft Dataverse Web API (OData v4)** endpoints and bi-directional synchronization with a simulated third-party **E-Commerce / ERP Billing** system.

## Key Capabilities Covered
- **OAuth 2.0 Authentication:** Validates `client_credentials` token acquisition, Bearer token authorization, and `401 Unauthorized` rejection.
- **Dataverse OData v4 CRUD & JSON Schema:** Validates `WhoAmI`, Account creation (`POST`), revenue updates (`PATCH`), cleanup (`DELETE`), OData headers, and JSON Schema contracts.
- **CRM-to-ERP Integration & Webhooks:** Creates a Dataverse Sales Order, invokes the custom action `new_SyncOrderToERP`, verifies order arrival in the external ERP system, triggers an inbound billing webhook (`Invoiced`), and confirms status synchronization back in Dataverse.
- **Negative & Boundary Validation:** Tests missing Bearer tokens (`401`), negative order totals (`400`), and non-existent entity GUIDs (`404`).
- **Pre-Test Utilities:** Includes reusable environment health-check (`scripts/health-check.js`) and test-data seeding (`scripts/seed-test-data.js`) scripts.
- **CI/CD & Reporting:** Generates Newman HTML (`reports/newman-report.html`) and JSON reports, integrated with GitHub Actions.

## Project Structure
```text
dataverse-api-integration-suite/
├── .github/workflows/       # GitHub Actions CI/CD API test pipeline
├── mock-services/           # Built-in Dataverse OData v4 + ERP mock server
├── postman/                 # Postman Collection v2.1 & local/sandbox environments
├── schemas/                 # JSON Schema contracts (Account, Sales Order)
├── scripts/                 # Health check, data seeding & Newman suite runner
├── test-data/               # Reusable JSON seed payloads
└── package.json             # Dependencies & npm scripts
```

## Quick Start
```bash
npm install
npm test
```
