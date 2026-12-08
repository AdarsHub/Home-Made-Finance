import express from 'express';
import cors from 'cors';

const app = express();
app.set('etag', false);
app.use(cors({origin:'http://localhost:4200'}));
app.use(express.json());

app.get('/api/status',(req,res)=>{
res.set('Cache-Control', 'no-store');
res.status(200).json({message:'Backend server is running successfully!'})
})
app.listen(3000,()=>{
    console.log('Backend server is running on port 3000');
})
