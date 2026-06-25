import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { MongoClient, ObjectId } from 'mongodb';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;
const MONGODB_URI = process.env.MONGODB_URI;
const DB_NAME = process.env.DB_NAME || 'memo';

let invoicesCollection;

function getValidDate(value, fallback = new Date()) {
  if (!value) return fallback;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date;
}

function normalizeInvoice(invoice) {
  const now = new Date();
  const items = Array.isArray(invoice.items) ? invoice.items : [];

  return {
    ...invoice,
    items,
    subtotal: Number(invoice.subtotal || 0),
    vatAmount: Number(invoice.vatAmount || 0),
    discountAmount: Number(invoice.discountAmount || 0),
    deliveryCharge: Number(invoice.deliveryCharge || 0),
    total: Number(invoice.total || 0),
    createdAt: getValidDate(invoice.createdAt, now),
    updatedAt: now,
  };
}

// Simple in-memory fallback collection used when MongoDB is not available
function createInMemoryCollection() {
  const items = [];
  return {
    async insertOne(doc) {
      const insertedId = `${Date.now()}-${Math.random().toString(36).slice(2,8)}`;
      const record = { ...doc, _id: insertedId };
      if (!record.createdAt) record.createdAt = new Date().toISOString();
      items.push(record);
      return { insertedId };
    },
    async deleteOne(query = {}) {
      const index = items.findIndex((item) => {
        if (query._id) return item._id === query._id;
        if (query.invoiceNumber) return item.invoiceNumber === query.invoiceNumber;
        return false;
      });

      if (index === -1) return { deletedCount: 0 };

      items.splice(index, 1);
      return { deletedCount: 1 };
    },
    find(query = {}) {
      const results = items.filter(() => true);
      return {
        sort(sortObj) {
          const key = Object.keys(sortObj || {})[0];
          const dir = sortObj ? sortObj[key] : -1;
          const sorted = results.slice().sort((a, b) => {
            if (!a[key] && !b[key]) return 0;
            if (!a[key]) return 1 * dir;
            if (!b[key]) return -1 * dir;
            return (a[key] > b[key] ? 1 : -1) * dir;
          });
          return {
            async toArray() {
              return sorted;
            },
          };
        },
      };
    },
  };
}

async function connectDb() {
  if (!MONGODB_URI) {
    console.warn('No MONGODB_URI found; using in-memory fallback database.');
    invoicesCollection = createInMemoryCollection();
    return;
  }

  const client = new MongoClient(MONGODB_URI, {
    serverApi: {
      version: '1',
      strict: true,
      deprecationErrors: true,
    },
  });

  try {
    await client.connect();
    const db = client.db(DB_NAME);
    invoicesCollection = db.collection('invoices');
    await invoicesCollection.createIndex({ createdAt: -1 });
    await invoicesCollection.createIndex({ invoiceNumber: 1 });
    console.log(`Connected to MongoDB database "${DB_NAME}"`);
  } catch (err) {
    console.error('Could not connect to MongoDB, falling back to in-memory store:', err.message || err);
    invoicesCollection = createInMemoryCollection();
  }
}

app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.get('/api/invoices', async (req, res) => {
  try {
    const invoices = await invoicesCollection.find({}).sort({ createdAt: -1 }).toArray();
    res.json(invoices);
  } catch (error) {
    console.error('Failed to fetch invoices', error);
    res.status(500).json({ error: 'Failed to fetch invoices' });
  }
});

app.post('/api/invoices', async (req, res) => {
  try {
    const invoice = req.body;
    if (!invoice || !invoice.invoiceNumber) {
      return res.status(400).json({ error: 'Invalid invoice data' });
    }

    const savedInvoice = normalizeInvoice(invoice);
    const result = await invoicesCollection.insertOne(savedInvoice);
    res.status(201).json({ insertedId: result.insertedId });
  } catch (error) {
    console.error('Failed to save invoice', error);
    res.status(500).json({ error: 'Failed to save invoice' });
  }
});

app.delete('/api/invoices/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const query = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
    const result = await invoicesCollection.deleteOne(query);

    if (!result.deletedCount) {
      return res.status(404).json({ error: 'Invoice not found' });
    }

    res.json({ deletedCount: result.deletedCount });
  } catch (error) {
    console.error('Failed to delete invoice', error);
    res.status(500).json({ error: 'Failed to delete invoice' });
  }
});

app.get('/', (req, res) => {
  res.send('Invoice backend is running');
});

connectDb()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  })
  .catch((error) => {
    console.error('Could not connect to MongoDB:', error);
    process.exit(1);
  });
