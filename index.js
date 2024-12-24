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
    // const recoveredItemsCollection = db.collection('recoveredItems');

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

    // get all items posted by a specific user
    app.get('/myItems/:email', verifyToken, async (req, res) => {
      const email = req.params.email;
      const decodedEmail = req.user?.email;
      if (decodedEmail !== email)
        return res.status(401).send({ message: 'unauthorized access' });
      const query = { 'recovered.email': email };
      const result = await allCollection.find(query).toArray();
      res.send(result);
    });

    // delete a item from db
    app.delete('/item/:id', verifyToken, async (req, res) => {
      const id = req.params.id;
      const query = { _id: new ObjectId(id) };
      const result = await allCollection.deleteOne(query);
      res.send(result);
    });

    // get a single item data by id from db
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

    // save a recovered item in db
    // app.post('/add-recovered', async (req, res) => {
    //   const recoveredData = req.body;
    //   // 0. if a user placed a recovered already in this item
    //   const query = {
    //     email: recoveredData.email,
    //     itemId: recoveredData.itemId,
    //   };
    //   const alreadyExist = await recoveredCollection.findOne(query);
    //   console.log('If already exist-->', alreadyExist);
    //   if (alreadyExist)
    //     return res
    //       .status(400)
    //       .send('You have already placed a recovered on this item!');
    //   // 1. Save data in recovered collection

    //   const result = await recoveredCollection.insertOne(recoveredData);

    //   // 2. Increase recovered count in all collection
    //   const filter = { _id: new ObjectId(recoveredData.itemId) };
    //   const update = {
    //     $inc: { bid_count: 1 },
    //   };
    //   const updateRecoveredCount = await allCollection.updateOne(
    //     filter,
    //     update
    //   );
    //   console.log(updateRecoveredCount);
    //   res.send(result);
    // });

    app.post('/add-recovered', async (req, res) => {
      const recoveredData = req.body;
      const result = await recoveredCollection.insertOne(recoveredData);
      res.send(result);
    });

    // get all recovered for a specific user

    // app.get('/recovered/:email', verifyToken, async (req, res) => {
    //   const isRecovered = req.query.recovered;
    //   const email = req.params.email;
    //   const decodedEmail = req.user?.email;
    //   if (decodedEmail !== email)
    //     return res.status(401).send({ message: 'unauthorized access' });

    //   let query = {};
    //   if (isRecovered) {
    //     query.recovered = email;
    //   } else {
    //     query.email = email;
    //   }

    //   const result = await recoveredCollection.find(query).toArray();
    //   res.send(result);
    // });

    // app.get('/recovered/:email', verifyToken, async (req, res) => {
    //   try {
    //     const isRecovered = req.query.recovered; // Query parameter for filtering
    //     const email = req.params.email; // Email parameter from the route
    //     const decodedEmail = req.user?.email; // Decoded email from token

    //     // Verify if the email matches the authenticated user
    //     if (decodedEmail !== email) {
    //       return res.status(401).send({ message: 'Unauthorized access' });
    //     }

    //     // Build the query conditionally
    //     let query = {};
    //     if (isRecovered === 'true') {
    //       query['recovered.email'] = email; // Matches recovered items
    //     } else {
    //       query['recoveredBy.email'] = email; // Matches items recovered by the user
    //     }

    //     // Fetch data from MongoDB
    //     const result = await recoveredCollection.find(query).toArray();

    //     // If no data is found, send an appropriate response
    //     if (!result.length) {
    //       return res.status(404).send({ message: 'No recovered items found.' });
    //     }

    //     // Send the result back to the client
    //     res.status(200).send(result);
    //   } catch (error) {
    //     console.error('Error fetching recovered items:', error);
    //     res.status(500).send({ message: 'Server error', error: error.message });
    //   }
    // });

    app.get('/recovered/:email', verifyToken, async (req, res) => {
      try {
        const email = req.params.email; // Get email from route params
        const decodedEmail = req.user?.email; // Get the decoded email from token

        // Check if the decoded email matches the requested email
        if (decodedEmail !== email) {
          return res.status(401).send({ message: 'Unauthorized access' });
        }

        // Query the database to find requests where the email is either in 'recovered.email' or 'recoveredBy.email'
        const query = {
          $or: [
            { 'recovered.email': email }, // Items recovered by this user
            { 'recoveredBy.email': email }, // Items this user has recovered
          ],
        };

        const result = await recoveredCollection.find(query).toArray();

        // If no data is found, send an appropriate response
        if (!result.length) {
          return res.status(404).send({ message: 'No recovered items found.' });
        }

        // Send the result back to the client
        res.status(200).send(result);
      } catch (error) {
        console.error('Error fetching recovered items:', error);
        res.status(500).send({ message: 'Server error', error: error.message });
      }
    });

    // Endpoint to get all requests made by or received by the user
    app.get('/all-requests/:email', verifyToken, async (req, res) => {
      try {
        const email = req.params.email; // The email parameter from the URL
        const decodedEmail = req.user?.email; // Decoded email from the token

        // Verify if the decoded email matches the provided email
        if (decodedEmail !== email) {
          return res.status(401).send({ message: 'Unauthorized access' });
        }

        // Fetch requests where the user is either the requester or the recipient
        const result = await recoveredCollection
          .find({
            $or: [
              { 'recovered.email': email }, // Requests made to the user
              { 'recoveredBy.email': email }, // Requests made by the user
            ],
          })
          .toArray();

        // If no data is found, return a 404 response
        if (!result.length) {
          return res.status(404).send({ message: 'No requests found.' });
        }

        // Send the fetched requests to the client
        res.status(200).send(result);
      } catch (error) {
        console.error('Error fetching requests:', error);
        res.status(500).send({ message: 'Server error', error: error.message });
      }
    });

    // update recovered item status
    app.patch('/recovered-status-update/:id', async (req, res) => {
      const id = req.params.id;
      const { status } = req.body;

      const filter = { _id: new ObjectId(id) };
      const updated = {
        $set: { status },
      };
      const result = await recoveredCollection.updateOne(filter, updated);
      res.send(result);
    });

    // get all items with filter, search and sort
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
