const http = require('http');
const crypto = require('crypto');

const PORT = process.env.PORT || 3651;
const VALID_CLIENT_ID = process.env.OAUTH_CLIENT_ID || 'd365-qa-client-id';
const VALID_CLIENT_SECRET = process.env.OAUTH_CLIENT_SECRET || 'd365-qa-super-secret';

const state = {
  tokens: new Set(),
  accounts: new Map(),
  salesOrders: new Map(),
  erpOrders: new Map(),
  webhookLogs: [],
};

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; odata.metadata=minimal',
    'OData-Version': '4.0',
    ...extraHeaders,
  });
  res.end(JSON.stringify(payload));
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        // Support application/x-www-form-urlencoded for OAuth 2.0
        const params = new URLSearchParams(raw);
        const obj = {};
        for (const [k, v] of params.entries()) obj[k] = v;
        resolve(obj);
      }
    });
    req.on('error', reject);
  });
}

function isAuthorized(req) {
  const auth = req.headers['authorization'] || '';
  if (!auth.startsWith('Bearer ')) return false;
  const token = auth.slice(7).trim();
  return state.tokens.has(token);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = url.pathname;
  const method = req.method;

  // Health Checks
  if (method === 'GET' && pathname === '/health') {
    return sendJson(res, 200, { status: 'healthy', service: 'dataverse-and-erp-mock' });
  }
  if (method === 'GET' && pathname === '/erp/api/v1/health') {
    return sendJson(res, 200, { status: 'healthy', system: 'External-ERP-Billing-v1' });
  }

  // OAuth 2.0 Token Endpoint
  if (method === 'POST' && pathname === '/oauth2/v2.0/token') {
    const body = await parseBody(req);
    if (
      body.grant_type !== 'client_credentials' ||
      body.client_id !== VALID_CLIENT_ID ||
      body.client_secret !== VALID_CLIENT_SECRET
    ) {
      return sendJson(res, 401, {
        error: 'invalid_client',
        error_description: 'Invalid OAuth 2.0 client_id, client_secret, or grant_type.',
      });
    }
    const token = `d365_mock_${crypto.randomBytes(16).toString('hex')}`;
    state.tokens.add(token);
    return sendJson(res, 200, {
      token_type: 'Bearer',
      expires_in: 3599,
      access_token: token,
    });
  }

  // All Dataverse & ERP Integration endpoints require Bearer Auth
  if (pathname.startsWith('/api/data/v9.2/') || pathname.startsWith('/erp/api/v1/')) {
    if (!isAuthorized(req)) {
      return sendJson(res, 401, {
        error: {
          code: '0x80040220',
          message: 'Unauthorized: Missing or invalid OAuth 2.0 Bearer token.',
        },
      });
    }
  }

  // Dataverse WhoAmI
  if (method === 'GET' && pathname === '/api/data/v9.2/WhoAmI') {
    return sendJson(res, 200, {
      '@odata.context': `http://localhost:${PORT}/api/data/v9.2/$metadata#Microsoft.Dynamics.CRM.WhoAmIResponse`,
      BusinessUnitId: '11111111-1111-1111-1111-111111111111',
      UserId: '22222222-2222-2222-2222-222222222222',
      OrganizationId: '33333333-3333-3333-3333-333333333333',
    });
  }

  // Dataverse Accounts: POST & GET collection
  if (pathname === '/api/data/v9.2/accounts' && method === 'POST') {
    const body = await parseBody(req);
    if (!body.name) {
      return sendJson(res, 400, {
        error: { code: '0x80040203', message: 'Validation Error: Account "name" is required.' },
      });
    }
    const id = crypto.randomUUID();
    const record = {
      '@odata.context': `http://localhost:${PORT}/api/data/v9.2/$metadata#accounts/$entity`,
      accountid: id,
      name: body.name,
      accountnumber: body.accountnumber || `ACC-${Date.now().toString().slice(-4)}`,
      emailaddress1: body.emailaddress1 || '',
      revenue: Number(body.revenue || 0),
      statecode: 0,
    };
    state.accounts.set(id, record);
    return sendJson(res, 201, record, {
      'OData-EntityId': `http://localhost:${PORT}/api/data/v9.2/accounts(${id})`,
    });
  }

  if (pathname === '/api/data/v9.2/accounts' && method === 'GET') {
    return sendJson(res, 200, {
      '@odata.context': `http://localhost:${PORT}/api/data/v9.2/$metadata#accounts`,
      value: Array.from(state.accounts.values()),
    });
  }

  // Dataverse Single Account: GET / PATCH / DELETE
  const accountMatch = pathname.match(/^\/api\/data\/v9\.2\/accounts\(([^)]+)\)$/);
  if (accountMatch) {
    const id = accountMatch[1];
    const existing = state.accounts.get(id);
    if (!existing) {
      return sendJson(res, 404, {
        error: { code: '0x80040217', message: `Account with id ${id} does not exist.` },
      });
    }
    if (method === 'GET') {
      return sendJson(res, 200, existing);
    }
    if (method === 'PATCH') {
      const body = await parseBody(req);
      const updated = { ...existing, ...body, accountid: id };
      state.accounts.set(id, updated);
      return sendJson(res, 200, updated);
    }
    if (method === 'DELETE') {
      state.accounts.delete(id);
      res.writeHead(204);
      return res.end();
    }
  }

  // Dataverse Sales Orders: POST & GET
  if (pathname === '/api/data/v9.2/salesorders' && method === 'POST') {
    const body = await parseBody(req);
    if (!body.name || !body.customerid_value) {
      return sendJson(res, 400, {
        error: {
          code: '0x80040203',
          message: 'Validation Error: "name" and "customerid_value" are required.',
        },
      });
    }
    if (Number(body.totalamount) < 0) {
      return sendJson(res, 400, {
        error: {
          code: '0x80040204',
          message: 'Boundary Error: "totalamount" cannot be negative.',
        },
      });
    }
    const id = crypto.randomUUID();
    const order = {
      '@odata.context': `http://localhost:${PORT}/api/data/v9.2/$metadata#salesorders/$entity`,
      salesorderid: id,
      name: body.name,
      customerid_value: body.customerid_value,
      totalamount: Number(body.totalamount || 0),
      statuscode: 'New',
    };
    state.salesOrders.set(id, order);
    return sendJson(res, 201, order);
  }

  const orderMatch = pathname.match(/^\/api\/data\/v9\.2\/salesorders\(([^)]+)\)$/);
  if (orderMatch && method === 'GET') {
    const order = state.salesOrders.get(orderMatch[1]);
    if (!order) {
      return sendJson(res, 404, {
        error: { code: '0x80040217', message: `SalesOrder ${orderMatch[1]} not found.` },
      });
    }
    return sendJson(res, 200, order);
  }

  // Dataverse Custom Action: Sync Order to External ERP
  if (pathname === '/api/data/v9.2/new_SyncOrderToERP' && method === 'POST') {
    const body = await parseBody(req);
    const order = state.salesOrders.get(body.salesorderid);
    if (!order) {
      return sendJson(res, 404, {
        error: { code: '0x80040217', message: 'SalesOrder not found for ERP synchronization.' },
      });
    }
    order.statuscode = 'Submitted';
    const erpOrderId = `ERP-ORD-${Date.now().toString().slice(-5)}`;
    const erpRecord = {
      erpOrderId,
      crmSalesOrderId: order.salesorderid,
      orderName: order.name,
      customerId: order.customerid_value,
      amount: order.totalamount,
      billingStatus: 'PendingInvoice',
      syncedAt: new Date().toISOString(),
    };
    state.erpOrders.set(order.salesorderid, erpRecord);
    state.webhookLogs.push({
      event: 'CRM_ORDER_SYNCED_TO_ERP',
      crmSalesOrderId: order.salesorderid,
      erpOrderId,
      timestamp: new Date().toISOString(),
    });
    return sendJson(res, 200, {
      syncStatus: 'Synced',
      erpOrderId,
      crmSalesOrderId: order.salesorderid,
    });
  }

  // External ERP: List Synced Orders
  if (pathname === '/erp/api/v1/orders' && method === 'GET') {
    return sendJson(res, 200, {
      count: state.erpOrders.size,
      orders: Array.from(state.erpOrders.values()),
    });
  }

  // External ERP -> CRM Billing Webhook
  if (pathname === '/erp/api/v1/webhooks/billing-update' && method === 'POST') {
    const body = await parseBody(req);
    const order = state.salesOrders.get(body.crmSalesOrderId);
    const erpOrder = state.erpOrders.get(body.crmSalesOrderId);
    if (!order || !erpOrder) {
      return sendJson(res, 404, { error: 'Order not found for billing webhook.' });
    }
    erpOrder.billingStatus = body.billingStatus || 'Invoiced';
    order.statuscode = 'Invoiced';
    state.webhookLogs.push({
      event: 'ERP_BILLING_WEBHOOK_PROCESSED',
      crmSalesOrderId: order.salesorderid,
      billingStatus: erpOrder.billingStatus,
      timestamp: new Date().toISOString(),
    });
    return sendJson(res, 200, {
      received: true,
      crmSalesOrderId: order.salesorderid,
      updatedCrmStatus: order.statuscode,
    });
  }

  if (pathname === '/erp/api/v1/webhooks/logs' && method === 'GET') {
    return sendJson(res, 200, { logs: state.webhookLogs });
  }

  return sendJson(res, 404, { error: { message: `Route ${method} ${pathname} not found.` } });
});

server.listen(PORT, () => {
  console.log(`Dataverse Web API & ERP Mock Server running at http://localhost:${PORT}`);
});
