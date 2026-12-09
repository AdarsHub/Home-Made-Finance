import { Router } from 'express';
import mongoose from 'mongoose';

const router = Router();

const customerSchema = new mongoose.Schema({
  name: { type: String, required: true },
  phone: { type: String, required: true },
  loanAmount: { type: Number, default: 0 },
  paidAmount: { type: Number, default: 0 }
}, { timestamps: true });

const Customer = mongoose.model('Customer', customerSchema);

// Full URL becomes: GET /api/customers
router.get('/', async (req, res) => {
  const customers = await Customer.find().sort({ createdAt: -1 });
  res.json(customers);
});

// Full URL becomes: POST /api/customers
router.post('/', async (req, res) => {
  const customer = await Customer.create(req.body);
  res.status(201).json(customer);
});

// Full URL becomes: PUT /api/customers/:id
router.put('/:id', async (req, res) => {
  const updated = await Customer.findByIdAndUpdate(req.params.id, req.body, { new: true });
  res.json(updated);
});

// Full URL becomes: POST /api/customers/:id/pay
router.post('/:id/pay', async (req, res) => {
  const amount = Number(req.body.amount);
  const updated = await Customer.findByIdAndUpdate(
    req.params.id,
    { $inc: { paidAmount: amount } },
    { new: true }
  );
  res.json(updated);
});

export default router;