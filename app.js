require('dotenv').config();
const express = require('express');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const bodyParser = require('body-parser');
const path = require('path');
const session = require('express-session');

// Initialize app and set up middleware
const app = express();
const pool = new Pool({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_NAME,
  password: process.env.DB_PASSWORD,
  port: Number(process.env.DB_PORT),
});

app.set('view engine', 'ejs');
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => {
  res.redirect('/home');
});

// Session setup
app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: true,
  cookie: { secure: false }  // Set to true if using HTTPS
}));

const requireAdmin = (req, res, next) => {
  if (!req.session.user) {
    return res.redirect('/admin-login');
  }

  next();
};

// Home Route
app.get('/home', (req, res) => {
  const featuredWork = [
    { title: 'Wedding Photos', imageUrl: 'https://via.placeholder.com/600x400' },
    { title: 'Portraits', imageUrl: 'https://via.placeholder.com/600x400' },
    { title: 'Events', imageUrl: 'https://via.placeholder.com/600x400' },
    { title: 'Nature Photography', imageUrl: 'https://via.placeholder.com/600x400' }
  ];
  res.render('home', { featuredWork });
});

// About Page Route
app.get('/about', (req, res) => {
  res.render('about');
});

app.get('/experience-page', (req, res) => {
  res.render('experience-page');
});

app.get('/admin-signup', (req, res) => {
  res.render('admin-signup');
});

// Admin Signup Route
app.post('/admin-signup', (req, res) => {
  const { username, email, password } = req.body;

  bcrypt.hash(password, 10, function(err, hash) {
    if (err) {
      console.log(err);
      return res.status(500).send("Error hashing password");
    }

    const query = `INSERT INTO users (username, email, password, role) VALUES ($1, $2, $3, $4)`;
    const values = [username, email, hash, 'admin'];

    pool.query(query, values, (err, result) => {
      if (err) {
        console.log(err);
        return res.status(500).send("Error saving user to the database");
      }

      res.redirect('/admin-dashboard');
    });
  });
});

// Admin Login Route
app.get('/admin-login', (req, res) => {
  res.render('admin-login');
});

// Handle Admin Login
app.post('/admin-login', (req, res) => {
  const { email, password } = req.body;

  pool.query('SELECT * FROM users WHERE email = $1', [email], (err, result) => {
    if (err || result.rows.length === 0) {
      return res.status(401).send("User not found");
    }

    const user = result.rows[0];
    bcrypt.compare(password, user.password, (err, isMatch) => {
      if (err || !isMatch) {
        return res.status(401).send("Invalid credentials");
      }

      req.session.user = user;
      res.redirect('/admin-dashboard');
    });
  });
});

// Admin Dashboard Route
app.get('/admin-dashboard', requireAdmin, (req, res) => {
  pool.query('SELECT * FROM portfolio', (err, result) => {
    if (err) {
      console.log(err);
      return res.status(500).send("Error fetching portfolio data");
    }

    const portfolioItems = result.rows;
    res.render('admin-dashboard', { admin: req.session.user, portfolioItems });
  });
});

// Admin Logout Route
app.get('/admin-logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      console.log(err);
    }
    res.redirect('/admin-login');
  });
});

const saveContactMessage = (req, res) => {
  const { name, email, message } = req.body;

  pool.query(
    'INSERT INTO messages (name, email, message) VALUES ($1, $2, $3)',
    [name, email, message],
    (err, result) => {
      if (err) {
        console.log('Error inserting message:', err);
        return res.status(500).send('Error saving message');
      }
      res.redirect('/home');
    }
  );
};

// Contact Route (Save messages)
app.post('/contact', saveContactMessage);
app.post('/submit-contact', saveContactMessage);

// Contact Page Route (Display contact form)
app.get('/contact', (req, res) => {
  res.render('contact');
});

// Portfolio Route
app.get('/portfolio', (req, res) => {
  pool.query('SELECT * FROM portfolio', (err, result) => {
    if (err) throw err;
    res.render('portfolio', { portfolio: result.rows });
  });
});

app.get('/add-portfolio', requireAdmin, (req, res) => {
  res.render('add-portfolio');
});

app.post('/add-portfolio', requireAdmin, (req, res) => {
  const { title, description, imageUrl } = req.body;

  pool.query(
    'INSERT INTO portfolio (title, description, image_url) VALUES ($1, $2, $3)',
    [title, description, imageUrl],
    (err) => {
      if (err) {
        console.log('Error adding portfolio item:', err);
        return res.status(500).send('Error adding portfolio item');
      }

      res.redirect('/admin-dashboard');
    }
  );
});

app.get('/view-messages', requireAdmin, (req, res) => {
  pool.query('SELECT * FROM messages ORDER BY id DESC', (err, result) => {
    if (err) {
      console.log('Error fetching messages:', err);
      return res.status(500).send('Error fetching messages');
    }

    res.render('view-messages', { messages: result.rows });
  });
});

app.post('/mark-read/:id', requireAdmin, (req, res) => {
  pool.query('UPDATE messages SET is_read = true WHERE id = $1', [req.params.id], (err) => {
    if (err) {
      console.log('Error marking message as read:', err);
      return res.status(500).send('Error marking message as read');
    }

    res.redirect('/view-messages');
  });
});

app.post('/delete-message/:id', requireAdmin, (req, res) => {
  pool.query('DELETE FROM messages WHERE id = $1', [req.params.id], (err) => {
    if (err) {
      console.log('Error deleting message:', err);
      return res.status(500).send('Error deleting message');
    }

    res.redirect('/view-messages');
  });
});

// Admin Settings Route
app.get('/admin-settings', requireAdmin, (req, res) => {
  res.render('admin-settings', {
    admin: req.session.user,
    error: null,
    success: null
  });
});

app.post('/admin-settings', requireAdmin, (req, res) => {
  const { email, password, confirmPassword } = req.body;

  if (password !== confirmPassword) {
    return res.render('admin-settings', {
      admin: req.session.user,
      error: 'Passwords do not match',
      success: null
    });
  }

  bcrypt.hash(password, 10, (err, hash) => {
    if (err) {
      console.log(err);
      return res.status(500).send('Error hashing password');
    }

    pool.query(
      'UPDATE users SET email = $1, password = $2 WHERE id = $3',
      [email, hash, req.session.user.id],
      (updateErr) => {
        if (updateErr) {
          console.log(updateErr);
          return res.status(500).send('Error updating admin settings');
        }

        req.session.user.email = email;
        res.render('admin-settings', {
          admin: req.session.user,
          error: null,
          success: 'Settings updated successfully'
        });
      }
    );
  });
});

// Update admin details
app.post('/update-admin', requireAdmin, (req, res) => {
  const { username, email } = req.body;
  pool.query(
    'UPDATE users SET username = $1, email = $2 WHERE id = $3',
    [username, email, req.session.user.id],
    (err, result) => {
      if (err) throw err;
      req.session.user.username = username;  // Update session with new username
      res.redirect('/admin-settings');
    }
  );
});

app.get('/privacy-policy', (req, res) => {
  res.send('<h1>Privacy Policy</h1><p>Privacy policy page coming soon.</p><p><a href="/admin-dashboard">Back to dashboard</a></p>');
});

app.get('/terms-of-service', (req, res) => {
  res.send('<h1>Terms of Service</h1><p>Terms of service page coming soon.</p><p><a href="/admin-dashboard">Back to dashboard</a></p>');
});

const PORT = process.env.PORT || 3000;

const server = app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Change PORT in .env or stop the other server.`);
    process.exit(1);
  }

  throw err;
});
