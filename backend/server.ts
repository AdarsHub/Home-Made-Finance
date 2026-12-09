import cors from 'cors';
import express from 'express';

const app = express();
app.set('etag', false);
app.use(cors({ origin: 'http://localhost:4200' }));
app.use(express.json());

app.get('/api/status', (_request, response) => {
  response.set('Cache-Control', 'no-store');
  response.status(200).json({ message: 'Backend server is running successfully!' });
});

app.listen(3000, () => {
  console.log('Backend server is running on port 3000');
});
