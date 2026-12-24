import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import mongoose from 'mongoose';
import dns from 'node:dns';
import zlib from 'node:zlib';
import adminRoutes from './routes/admin.route';
import attachmentRoutes from './routes/attachment.route';
import customerRoutes from './routes/customer.route';
import dashboardRoutes from './routes/dashboard.route';
import loanRoutes from './routes/loan.route';
import transactionRoutes from './routes/transaction.route';

dns.setServers(['8.8.8.8', '1.1.1.1']);
dotenv.config();

const app = express();
app.set('etag', false);
app.use(
  cors({
    origin: [
      'http://localhost:4200',
      'http://127.0.0.1:4200',
      'http://localhost:4000',
      'http://127.0.0.1:4000',
    ],
    allowedHeaders: ['Content-Type', 'Authorization'],
    exposedHeaders: ['Content-Disposition'],
  })
);
app.use(express.json());
app.use((req, res, next) => {
  const acceptEncoding = req.headers['accept-encoding'] || '';
  if (!acceptEncoding.includes('gzip')) {
    return next();
  }
  const origJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    const raw = Buffer.from(JSON.stringify(body), 'utf8');
    if (raw.length < 1024) {
      return origJson(body);
    }
    zlib.gzip(raw, (err, compressed) => {
      if (err || res.headersSent) {
        return origJson(body);
      }
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Length', compressed.length);
      res.end(compressed);
    });
    return res;
  }) as typeof res.json;
  next();
});

const mongoUri = process.env.MONGO_URI;
if (!mongoUri) {
  console.error('MongoDB connection error: MONGO_URI is not defined in .env');
} else {
  mongoose
    .connect(mongoUri, { serverSelectionTimeoutMS: 5000 })
    .then(() => console.log('Connected to MongoDB Atlas!'))
    .catch((err) => console.error('MongoDB connection error:', err));
}

app.get('/api/status', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.status(200).json({ message: 'Backend server is running successfully!' });
});

app.use('/api/admin', adminRoutes);
app.use('/api/attachments', attachmentRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/loans', loanRoutes);
app.use('/api/transactions', transactionRoutes);

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`Backend server is running on port ${port}`);
});
