const express = require('express');
const cors = require('cors');
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
require('dotenv').config();
const jwt = require('jsonwebtoken');
const port = process.env.PORT || 7000;
const app = express();
const cookieParser = require('cookie-parser');
const multer = require('multer');
const corsOptions = {
  origin: ['http://localhost:5174'],
  credentials: true,
  optionalSuccessStatus: 200,
};

app.use(cors(corsOptions));
app.use(express.json());
app.use(cookieParser());

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.xg04b.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

// verifyToken
const verifyToken = (req, res, next) => {
  const token = req.cookies?.token;
  if (!token) return res.status(401).send({ message: 'unauthorized access' });
  jwt.verify(token, process.env.SECRET_KEY, (err, decoded) => {
    if (err) {
      return res.status(401).send({ message: 'unauthorized access' });
    }
    req.user = decoded;
  });

  next();
};

// Multer setup for file uploads
const storage = multer.memoryStorage();
const upload = multer({ storage: storage });

async function run() {
  try {
    const db = client.db('whereIsIt-db');
    const allCollection = db.collection('lost&Found');
    const recoveredCollection = db.collection('recovered');
    const recoveredItemsCollection = db.collection('recoveredItems');

    // generate jwt
    app.post('/jwt', async (req, res) => {
      const email = req.body;
      // create token
      const token = jwt.sign(email, process.env.SECRET_KEY, {
        expiresIn: '365d',
      });
      console.log(token);
      res
        .cookie('token', token, {
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'strict',
        })
        .send({ success: true });
    });

    // logout || clear cookie from browser
    app.get('/logout', async (req, res) => {
      res
        .clearCookie('token', {
          maxAge: 0,
          secure: process.env.NODE_ENV === 'production',
          sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'strict',
        })
        .send({ success: true });
    });

    // save a itemData in db
    app.post('/add-item', async (req, res) => {
      const itemData = req.body;
      const result = await allCollection.insertOne(itemData);
      console.log(result);
      res.send(result);
    });

    // get all item data from db
    app.get('/items', async (req, res) => {
      const result = await allCollection.find().toArray();
      res.send(result);
    });

    // get all jobs posted by a specific user
    app.get('/items/:email', verifyToken, async (req, res) => {
      const email = req.params.email;
      const decodedEmail = req.user?.email;
      // console.log('email from token-->', decodedEmail)
      // console.log('email from params-->', email)
      if (decodedEmail !== email)
        return res.status(401).send({ message: 'unauthorized access' });
      const query = { 'buyer.email': email };
      const result = await allCollection.find(query).toArray();
      res.send(result);
    });

    // get all items posted by a specific user
    app.get('/myItems/:email', verifyToken, async (req, res) => {
      const email = req.params.email;
      const decodedEmail = req.user?.email;
      if (decodedEmail !== email)
        return res.status(401).send({ message: 'unauthorized access' });
      const query = { contactEmail: email };
      const result = await allCollection.find(query).toArray();
      res.send(result);
    });

    // delete a job from db
    app.delete('/item/:id', verifyToken, async (req, res) => {
      const id = req.params.id;
      const query = { _id: new ObjectId(id) };
      const result = await allCollection.deleteOne(query);
      res.send(result);
    });

    // get a single job data by id from db
    app.get('/item/:id', async (req, res) => {
      const id = req.params.id;
      const query = { _id: new ObjectId(id) };
      const result = await allCollection.findOne(query);
      res.send(result);
    });

    // update an item in db
    app.put('/item/:id', async (req, res) => {
      const id = req.params.id;
      const itemData = req.body;
      const updated = {
        $set: itemData,
      };
      const query = { _id: new ObjectId(id) };
      const options = { upsert: true };
      const result = await allCollection.updateOne(query, updated, options);
      console.log(result);
      res.send(result);
    });

    // save a bid data in db
    app.post('/add-bid', async (req, res) => {
      const bidData = req.body;
      // 0. if a user placed a bid already in this job
      const query = { email: bidData.email, jobId: bidData.jobId };
      const alreadyExist = await recoveredCollection.findOne(query);
      console.log('If already exist-->', alreadyExist);
      if (alreadyExist)
        return res
          .status(400)
          .send('You have already placed a bid on this job!');
      // 1. Save data in recovered collection

      const result = await recoveredCollection.insertOne(bidData);

      // 2. Increase bid count in jobs collection
      const filter = { _id: new ObjectId(bidData.jobId) };
      const update = {
        $inc: { bid_count: 1 },
      };
      const updateBidCount = await allCollection.updateOne(filter, update);
      console.log(updateBidCount);
      res.send(result);
    });

    // save a recovered item in db
    app.post('/recovered-items', async (req, res) => {
      const recoveredItem = req.body;
      const result = await recoveredItemsCollection.insertOne(recoveredItem);
      res.send(result);
    });

    // update bid status
    app.patch('/bid-status-update/:id', async (req, res) => {
      const id = req.params.id;
      const { status } = req.body;

      const filter = { _id: new ObjectId(id) };
      const updated = {
        $set: { status },
      };
      const result = await recoveredCollection.updateOne(filter, updated);
      res.send(result);
    });

    // get all jobs
    app.get('/all-items', async (req, res) => {
      const filter = req.query.filter;
      const search = req.query.search;
      const sort = req.query.sort;
      let options = {};
      if (sort) options = { sort: { deadline: sort === 'asc' ? 1 : -1 } };
      let query = {
        title: {
          $regex: search,
          $options: 'i',
        },
      };
      if (filter) query.category = filter;
      const result = await allCollection.find(query, options).toArray();
      res.send(result);
    });

    // Send a ping to confirm a successful connection
    await client.db('admin').command({ ping: 1 });
    console.log(
      'Pinged your deployment. You successfully connected to MongoDB!'
    );
  } finally {
    // Ensures that the client will close when you finish/error
  }
}
run().catch(console.dir);
app.get('/', (req, res) => {
  res.send(`Hello from WhereIsIt Server.... ${port}`);
});

app.listen(port, () => console.log(`Server running on port ${port}`));
