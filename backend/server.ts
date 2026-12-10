import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import mongoose from 'mongoose';
import adminRoutes from './routes/admin.route';
import customerRoutes from './routes/customer.route';
import dns from 'node:dns';

dns.setServers(['8.8.8.8', '1.1.1.1']);
dotenv.config();

const app = express();
app.set('etag', false);
app.use(cors({ origin: 'http://localhost:4200' }));
app.use(express.json());

const mongoUri = process.env.MONGO_URI;
if (!mongoUri) {
  console.error('MongoDB connection error: MONGO_URI is not defined in .env');
} else {
  mongoose
    .connect(mongoUri)
    .then(() => console.log('Connected to MongoDB Atlas!'))
    .catch((err) => console.error('MongoDB connection error:', err));
}

app.get('/api/status', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.status(200).json({ message: 'Backend server is running successfully!' });
});

app.use('/api/admin', adminRoutes);
app.use('/api/customers', customerRoutes);

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`Backend server is running on port ${port}`);
});
