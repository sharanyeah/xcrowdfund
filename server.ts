import express from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { connectToDatabase, getDb } from './services/mongodb';
import * as path from "path";

const app = express();
const port = process.env.PORT || 3001;
const JWT_SECRET = process.env.SESSION_SECRET || 'crowdfundx-spine-secret';

app.use(cors());
app.use(express.json());

const authenticateToken = (req: any, res: any, next: any) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.sendStatus(401);
  jwt.verify(token, JWT_SECRET, (err: any, user: any) => {
    if (err) return res.sendStatus(403);
    req.user = user;
    next();
  });
};

connectToDatabase()
  .then(() => {
    const db = getDb();
    db.collection('users').createIndex({ email: 1 }, { unique: true });
    db.collection('users').createIndex({ id: 1 }, { unique: true });
    db.collection('projects').createIndex({ id: 1 }, { unique: true });
    app.listen(port, () => {
      console.log(`Backend server running on http://0.0.0.0:${port}`);
    });
  })
  .catch((err) => {
    console.error('Server failed to start due to database connection error:', err);
    process.exit(1);
  });

app.get('/api/projects', async (req, res) => {
  try {
    const db = getDb();
    const projects = await db.collection('projects').find({}).toArray();
    res.json(projects);
  } catch (error) {
    console.error('Fetch projects error:', error);
    res.status(500).json({ error: 'Failed to fetch projects' });
  }
});

// Create a single new project (authenticated — used by CreateProject form)
app.post('/api/projects/create', authenticateToken, async (req: any, res: any) => {
  try {
    const db = getDb();
    const project = req.body;
    delete project._id;
    const existing = await db.collection('projects').findOne({ id: project.id });
    if (existing) {
      await db.collection('projects').updateOne({ id: project.id }, { $set: project });
    } else {
      await db.collection('projects').insertOne(project);
    }
    res.json({ success: true });
  } catch (error) {
    console.error('Create project error:', error);
    res.status(500).json({ error: 'Failed to create project' });
  }
});

// Update a single project — any authenticated user can update (contributors add anchors/skills, creators approve)
app.patch('/api/projects/:id', authenticateToken, async (req: any, res: any) => {
  try {
    const db = getDb();
    const id = req.params.id;
    const updates = req.body;
    delete updates._id;
    const result = await db.collection('projects').updateOne({ id }, { $set: updates });
    if (result.matchedCount === 0) return res.status(404).json({ error: 'Project not found' });
    res.json({ success: true });
  } catch (error) {
    console.error('Update project error:', error);
    res.status(500).json({ error: 'Failed to update project' });
  }
});

app.post('/api/auth/signup', async (req, res) => {
  try {
    const db = getDb();
    const { email, password, name, ...rest } = req.body;
    if (!email || !password || !name) return res.status(400).json({ error: 'Missing required fields' });
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    const existing = await db.collection('users').findOne({ email: email.toLowerCase() });
    if (existing) return res.status(400).json({ error: 'Identity already registered' });
    const hashedPassword = await bcrypt.hash(password, 12);
    const newUser = {
      ...rest, name, email: email.toLowerCase(), password: hashedPassword,
      id: `u-${Date.now()}`, notifications: [], reputation: 50,
      avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${email}`
    };
    await db.collection('users').insertOne(newUser);
    const { password: _, ...userWithoutPassword } = newUser;
    const token = jwt.sign({ email: newUser.email, id: newUser.id }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ user: userWithoutPassword, token });
  } catch (error) {
    console.error('Signup error:', error);
    res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/api/auth/signin', async (req, res) => {
  try {
    const db = getDb();
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });
    const user = await db.collection('users').findOne({ email: email.toLowerCase() });
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });
    const passwordMatch = await bcrypt.compare(password, user.password);
    if (!passwordMatch) return res.status(401).json({ error: 'Invalid credentials' });
    const { password: _, ...userWithoutPassword } = user;
    const token = jwt.sign({ email: user.email, id: user.id }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ user: userWithoutPassword, token });
  } catch (error) {
    console.error('Signin error:', error);
    res.status(500).json({ error: 'Authentication failed' });
  }
});

app.get('/api/auth/me', authenticateToken, async (req: any, res: any) => {
  try {
    const db = getDb();
    const user = await db.collection('users').findOne({ email: req.user.email });
    if (!user) return res.status(404).json({ error: 'User not found' });
    const { password: _, ...userWithoutPassword } = user;
    res.json(userWithoutPassword);
  } catch (error) {
    res.status(500).json({ error: 'Session verification failed' });
  }
});

app.get('/api/user/:email', async (req, res) => {
  try {
    const db = getDb();
    const user = await db.collection('users').findOne({ email: req.params.email });
    if (!user) return res.status(404).json({ error: 'User not found' });
    const { password: _, ...userWithoutPassword } = user;
    res.json(userWithoutPassword);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

app.get('/api/user/by-id/:id', async (req, res) => {
  try {
    const db = getDb();
    const user = await db.collection('users').findOne({ id: req.params.id });
    if (!user) return res.status(404).json({ error: 'User not found' });
    const { password: _, ...userWithoutPassword } = user;
    res.json(userWithoutPassword);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

app.post('/api/user', authenticateToken, async (req: any, res: any) => {
  try {
    const db = getDb();
    const userUpdates = req.body;
    if (userUpdates.email && userUpdates.email.toLowerCase() !== req.user.email.toLowerCase()) {
      return res.status(403).json({ error: 'Unauthorized to update this profile' });
    }
    delete userUpdates._id;
    await db.collection('users').updateOne({ email: req.user.email }, { $set: userUpdates }, { upsert: true });
    res.json({ success: true });
  } catch (error) {
    console.error('Update user error:', error);
    res.status(500).json({ error: 'Failed to save user' });
  }
});

app.post('/api/notifications', authenticateToken, async (req: any, res: any) => {
  try {
    const db = getDb();
    const { targetUserId, notification } = req.body;
    if (!notification.id) notification.id = `n-${Date.now()}`;
    notification.timestamp = new Date().toISOString();
    notification.read = false;
    const result = await db.collection('users').updateOne(
      { id: targetUserId },
      { $push: { notifications: { $each: [notification], $position: 0 } } }
    );
    res.json({ success: result.modifiedCount > 0 });
  } catch (error) {
    console.error('Notification error:', error);
    res.status(500).json({ error: 'Failed to send notification' });
  }
});

app.delete('/api/projects/:id', authenticateToken, async (req, res) => {
  try {
    const db = getDb();
    const result = await db.collection('projects').deleteOne({ id: req.params.id });
    if (result.deletedCount === 0) return res.status(404).json({ error: 'Project not found' });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete project' });
  }
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', database: 'connected' });
});

app.post('/api/seed', async (req, res) => {
  try {
    const db = getDb();
    await db.collection('projects').deleteMany({});
    await db.collection('users').deleteMany({});

    const seedPassword = await bcrypt.hash('password123', 12);

    const dummyUsers = [
      {
        id: 'usr-001', name: 'Rohan Mehta', email: 'rohan.mehta@example.com', password: seedPassword,
        role: ['CREATOR'], verificationStatus: 'ROLE_VERIFIED', reputation: 88,
        avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=rohan.mehta@example.com',
        currentRole: 'Full-Stack Engineer & AI Researcher',
        bio: 'Building tech that saves lives — one sensor at a time. IIT Bombay grad, obsessed with making roads safer using machine learning.',
        workDescription: 'I architect production-grade AI systems that run on constrained hardware. My focus is on real-time computer vision for public-safety use cases. Former SDE-II at Zepto; currently building SafeRoute full-time.',
        location: 'Bangalore, Karnataka', joinDate: '2023-03-15',
        skills: ['React Native', 'Python', 'TensorFlow', 'AWS Lambda', 'OpenCV', 'Node.js', 'PostgreSQL'],
        expertise: ['Computer Vision', 'Mobile Development', 'Cloud Infrastructure'],
        socialLinks: [
          { id: 'sl1', label: 'GitHub', url: 'https://github.com' },
          { id: 'sl2', label: 'LinkedIn', url: 'https://linkedin.com' },
          { id: 'sl3', label: 'Portfolio', url: 'https://rohansaferouteai.dev' }
        ],
        upiId: 'rohan.mehta@upi', pastProjectsCount: { completed: 3, failed: 0 }, updateConsistency: 96, notifications: []
      },
      {
        id: 'usr-002', name: 'Priya Sharma', email: 'priya.sharma@example.com', password: seedPassword,
        role: ['CREATOR'], verificationStatus: 'ROLE_VERIFIED', reputation: 91,
        avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=priya.sharma@example.com',
        currentRole: 'Environmental Engineer & Solar Researcher',
        bio: 'Passionate about clean energy access for every Indian village. MSc Environmental Engineering, IIT Delhi. Believer in decentralized power grids.',
        workDescription: 'I design micro-grid architectures for off-grid rural communities using solar, battery storage, and smart load management. SolarNet is my third large-scale field deployment — each one reaching 200+ households.',
        location: 'Mumbai, Maharashtra', joinDate: '2023-05-20',
        skills: ['Solar System Design', 'GIS Mapping', 'MATLAB', 'AutoCAD', 'Battery Storage', 'Project Management'],
        expertise: ['Renewable Energy', 'Rural Electrification', 'Climate Research'],
        socialLinks: [
          { id: 'sl4', label: 'LinkedIn', url: 'https://linkedin.com' },
          { id: 'sl5', label: 'ResearchGate', url: 'https://researchgate.net' }
        ],
        upiId: 'priya.sharma@upi', pastProjectsCount: { completed: 2, failed: 0 }, updateConsistency: 94, notifications: []
      },
      {
        id: 'usr-003', name: 'Kavya Nair', email: 'kavya.nair@example.com', password: seedPassword,
        role: ['CREATOR'], verificationStatus: 'ROLE_VERIFIED', reputation: 93,
        avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=kavya.nair@example.com',
        currentRole: 'Legal Tech Founder & Policy Researcher',
        bio: 'Making legal aid a fundamental right, not a privilege. LLB + MBA. Founded LegalEase to break access barriers for 900 million underrepresented Indians.',
        workDescription: 'I combine legal research with NLP to build accessible tools for people who cannot afford lawyers. My systems handle 40+ languages and cover constitutional rights, consumer protection, and labour law.',
        location: 'New Delhi, Delhi', joinDate: '2023-01-08',
        skills: ['Legal Research', 'NLP', 'Python', 'Community Building', 'Policy Analysis', 'Hindi/Tamil/Kannada'],
        expertise: ['Legal Tech', 'AI Ethics', 'Social Justice'],
        socialLinks: [
          { id: 'sl6', label: 'LinkedIn', url: 'https://linkedin.com' },
          { id: 'sl7', label: 'Twitter/X', url: 'https://twitter.com' }
        ],
        upiId: 'kavya.nair@upi', pastProjectsCount: { completed: 1, failed: 0 }, updateConsistency: 98, notifications: []
      },
      {
        id: 'usr-004', name: 'Aryan Kapoor', email: 'aryan.kapoor@example.com', password: seedPassword,
        role: ['CREATOR'], verificationStatus: 'EMAIL_VERIFIED', reputation: 79,
        avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=aryan.kapoor@example.com',
        currentRole: 'Cultural Preservationist & Digital Artist',
        bio: 'If we don\'t document our heritage now, it disappears forever. Digitising 5,000 years of Indian folk art with photogrammetry and open-source tech.',
        workDescription: 'I lead field expeditions to tribal communities and folk art regions, capturing rare artforms using Lidar and photogrammetry rigs. My archive has catalogued 1,400+ artefacts across Rajasthan, Odisha, and Chhattisgarh.',
        location: 'Jaipur, Rajasthan', joinDate: '2023-07-12',
        skills: ['Photogrammetry', 'Lidar Scanning', 'Adobe Photoshop', 'Blender', 'Cultural Research', 'WebGL'],
        expertise: ['Cultural Preservation', 'Digital Art', '3D Digitisation'],
        socialLinks: [
          { id: 'sl8', label: 'Instagram', url: 'https://instagram.com' },
          { id: 'sl9', label: 'Portfolio', url: 'https://aryankapoor.art' }
        ],
        upiId: 'aryan.kapoor@upi', pastProjectsCount: { completed: 1, failed: 0 }, updateConsistency: 82, notifications: []
      },
      {
        id: 'usr-005', name: 'Suresh Reddy', email: 'suresh.reddy@example.com', password: seedPassword,
        role: ['CREATOR'], verificationStatus: 'ROLE_VERIFIED', reputation: 94,
        avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=suresh.reddy@example.com',
        currentRole: 'Agri-Tech Founder & Drone Specialist',
        bio: 'My family has farmed for 4 generations. I\'m using drones and AI so the next generation doesn\'t have to guess what\'s killing their crops.',
        workDescription: 'I build precision agriculture tools — specifically drone-mounted CV systems for early pest and disease detection. CropGuard has been deployed across 3,000 acres in Telangana with measurable yield improvements.',
        location: 'Hyderabad, Telangana', joinDate: '2022-11-03',
        skills: ['Drone Piloting', 'Computer Vision', 'Agricultural Science', 'IoT', 'Supply Chain', 'Embedded Systems'],
        expertise: ['Precision Agriculture', 'Drone Technology', 'Market Linkages'],
        socialLinks: [
          { id: 'sl10', label: 'LinkedIn', url: 'https://linkedin.com' },
          { id: 'sl11', label: 'GitHub', url: 'https://github.com' }
        ],
        upiId: 'suresh.reddy@upi', pastProjectsCount: { completed: 4, failed: 1 }, updateConsistency: 91, notifications: []
      },
      {
        id: 'usr-006', name: 'Meera Iyer', email: 'meera.iyer@example.com', password: seedPassword,
        role: ['CREATOR', 'SKILL_CONTRIBUTOR'], verificationStatus: 'ROLE_VERIFIED', reputation: 96,
        avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=meera.iyer@example.com',
        currentRole: 'Inclusive Education Designer',
        bio: 'Every child deserves to touch, feel, and understand science. Building tactile learning tools for students with visual impairments since 2019.',
        workDescription: 'I design and manufacture Braille + tactile STEM kits used in 220 special-need schools across South India. My curriculum is aligned with NCERT and has received the National Innovation Foundation grant in 2024.',
        location: 'Chennai, Tamil Nadu', joinDate: '2023-02-14',
        skills: ['Special Education', 'Braille Literacy', 'Curriculum Design', 'Product Prototyping', 'Inclusive UX', '3D Printing'],
        expertise: ['Assistive Technology', 'STEM Education', 'Disability Inclusion'],
        socialLinks: [
          { id: 'sl12', label: 'LinkedIn', url: 'https://linkedin.com' },
          { id: 'sl13', label: 'GitHub', url: 'https://github.com' }
        ],
        upiId: 'meera.iyer@upi', pastProjectsCount: { completed: 3, failed: 0 }, updateConsistency: 99, notifications: []
      },
      {
        id: 'usr-007', name: 'Nikhil Joshi', email: 'nikhil.joshi@example.com', password: seedPassword,
        role: ['SKILL_CONTRIBUTOR'], verificationStatus: 'EMAIL_VERIFIED', reputation: 82,
        avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=nikhil.joshi@example.com',
        currentRole: 'Senior ML Engineer',
        bio: 'I contribute ML expertise to projects that actually matter. 6 years at research labs; now freelancing to help purpose-driven builders ship faster.',
        workDescription: 'My specialty is taking ML prototypes from notebook to production — handling training pipelines, model compression for edge deployment, and MLOps infrastructure. I contribute to 3-4 projects simultaneously.',
        location: 'Bengaluru, Karnataka', joinDate: '2023-06-01',
        skills: ['TensorFlow', 'PyTorch', 'Computer Vision', 'NLP', 'MLOps', 'FastAPI', 'ONNX', 'Kubernetes'],
        expertise: ['Model Deployment', 'Edge AI', 'Natural Language Processing'],
        socialLinks: [
          { id: 'sl14', label: 'GitHub', url: 'https://github.com' },
          { id: 'sl15', label: 'Kaggle', url: 'https://kaggle.com' }
        ],
        pastProjectsCount: { completed: 8, failed: 1 }, updateConsistency: 89, notifications: []
      },
      {
        id: 'usr-008', name: 'Shreya Das', email: 'shreya.das@example.com', password: seedPassword,
        role: ['CREATOR'], verificationStatus: 'ROLE_VERIFIED', reputation: 87,
        avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=shreya.das@example.com',
        currentRole: 'Climate Researcher & IoT Engineer',
        bio: 'The air we breathe is invisible until it isn\'t. Building low-cost, open-source air quality monitors for cities that can\'t afford expensive stations.',
        workDescription: 'I design Arduino and ESP32-based PM2.5/CO2/VOC monitoring nodes with cloud dashboards. CleanAir has deployed 140 live sensors across Bhopal and Indore, publishing real-time AQI data for free public access.',
        location: 'Bhopal, Madhya Pradesh', joinDate: '2023-04-22',
        skills: ['Arduino', 'ESP32', 'MQTT', 'Python', 'InfluxDB', 'Grafana', 'Environmental Chemistry'],
        expertise: ['Air Quality Monitoring', 'IoT Systems', 'Open Data'],
        socialLinks: [
          { id: 'sl16', label: 'GitHub', url: 'https://github.com' },
          { id: 'sl17', label: 'Twitter/X', url: 'https://twitter.com' }
        ],
        upiId: 'shreya.das@upi', pastProjectsCount: { completed: 2, failed: 0 }, updateConsistency: 93, notifications: []
      },
      {
        id: 'usr-009', name: 'Vikram Pillai', email: 'vikram.pillai@example.com', password: seedPassword,
        role: ['CREATOR', 'SKILL_CONTRIBUTOR'], verificationStatus: 'ROLE_VERIFIED', reputation: 85,
        avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=vikram.pillai@example.com',
        currentRole: 'Blockchain Engineer & Healthcare Tech Founder',
        bio: 'Healthcare data should follow the patient, not the hospital. Building a permissioned blockchain that gives patients control of their own records.',
        workDescription: 'I architect Hyperledger Fabric networks for regulated industries. MediLink is my flagship — a consortium blockchain for 18 hospitals in Pune and Nashik with zero data breaches since launch.',
        location: 'Pune, Maharashtra', joinDate: '2022-09-18',
        skills: ['Hyperledger Fabric', 'Solidity', 'Web3.js', 'Node.js', 'Cryptography', 'FHIR', 'Go'],
        expertise: ['Blockchain Architecture', 'Healthcare IT', 'Smart Contract Auditing'],
        socialLinks: [
          { id: 'sl18', label: 'GitHub', url: 'https://github.com' },
          { id: 'sl19', label: 'LinkedIn', url: 'https://linkedin.com' }
        ],
        upiId: 'vikram.pillai@upi', pastProjectsCount: { completed: 3, failed: 0 }, updateConsistency: 87, notifications: []
      },
      {
        id: 'usr-010', name: 'Ananya Singh', email: 'ananya.singh@example.com', password: seedPassword,
        role: ['CREATOR', 'SKILL_CONTRIBUTOR'], verificationStatus: 'EMAIL_VERIFIED', reputation: 78,
        avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=ananya.singh@example.com',
        currentRole: 'UI/UX Designer & Music Producer',
        bio: 'Design and sound are both about removing friction. I build beautiful interfaces and run an indie artist collective that gives musicians a real shot.',
        workDescription: 'I split my time between UX consulting for social-impact startups and running SoundScape — a Kolkata-based music incubator that has helped 30+ indie artists release their debut albums.',
        location: 'Kolkata, West Bengal', joinDate: '2023-08-05',
        skills: ['Figma', 'React', 'Framer Motion', 'Ableton Live', 'Branding', 'User Research', 'Motion Design'],
        expertise: ['Product Design', 'Music Production', 'Brand Identity'],
        socialLinks: [
          { id: 'sl20', label: 'Portfolio', url: 'https://ananyasingh.design' },
          { id: 'sl21', label: 'SoundCloud', url: 'https://soundcloud.com' },
          { id: 'sl22', label: 'Instagram', url: 'https://instagram.com' }
        ],
        upiId: 'ananya.singh@upi', pastProjectsCount: { completed: 2, failed: 0 }, updateConsistency: 80, notifications: []
      }
    ];

    await db.collection('users').insertMany(dummyUsers);

    const d = (daysAgo: number) => new Date(Date.now() - daysAgo * 86400000).toISOString();

    const dummyProjects = [
      // ─── TECHNOLOGY 1 ────────────────────────────────────────────────────────
      {
        id: 'proj-tech-001',
        creatorId: 'usr-001', creatorName: 'Rohan Mehta',
        title: 'SafeRoute — AI Road Hazard Navigation',
        oneLineSummary: 'Real-time pothole and hazard alerts using on-device computer vision.',
        category: 'Technology', projectType: 'TECH_PRODUCT',
        problem: 'India records 500,000+ road accidents annually; 60% are attributed to poor road conditions, unlit hazards, or unmarked construction zones — all invisible to standard navigation apps.',
        solution: 'SafeRoute is a React Native app running a compressed MobileNetV3 model on-device to detect potholes, speed-breakers, stray animals, and road debris in real time. Alerts are crowd-sourced, verified, and pushed to all nearby drivers within 500m.',
        stack: 'React Native 0.74, Python 3.11, TensorFlow Lite 2.16, AWS Lambda + S3, OpenCV, PostgreSQL + PostGIS, Mapbox GL',
        fundingGoal: 45000, fundingRaised: 31200,
        backerIds: ['usr-007', 'usr-008', 'usr-003'],
        pendingAnchors: [
          { id: 'pa1', userId: 'usr-006', userName: 'Meera Iyer', amount: 3000, timestamp: d(2), status: 'PENDING' }
        ],
        upiId: 'rohan.mehta@upi', upiDisplayName: 'SafeRoute Labs',
        projectLinks: [
          { id: 'pl1', label: 'GitHub Repo', url: 'https://github.com/saferoute-ai', type: 'link' },
          { id: 'pl2', label: 'Demo Video', url: 'https://youtu.be/saferoute-demo', type: 'link' },
          { id: 'pl3', label: 'Technical Whitepaper', url: 'https://saferoute.dev/whitepaper', type: 'link' }
        ],
        contactEmail: 'rohan.mehta@example.com', duration: '9 Months',
        financialBreakdown: [
          { id: 'fb1', item: 'ML Model Training (GPU hours)', amount: 12000, description: 'AWS EC2 p3.2xlarge for 200 hours; fine-tuning on Indian road dataset.', status: 'SPENT' },
          { id: 'fb2', item: 'Mobile App Development', amount: 14000, description: 'React Native + Mapbox integration, iOS/Android builds.', status: 'ALLOCATED' },
          { id: 'fb3', item: 'Backend Infrastructure (12 months)', amount: 10000, description: 'Lambda, RDS, S3, API Gateway annual cost.', status: 'ALLOCATED' },
          { id: 'fb4', item: 'Field Testing & QA', amount: 5000, description: 'Fuel, equipment, and tester payments for 500km field trial.', status: 'ESTIMATED' },
          { id: 'fb5', item: 'App Store Publishing & Legal', amount: 4000, description: 'Accounts, EULA drafting, GDPR compliance.', status: 'ESTIMATED' }
        ],
        skillsNeeded: ['React Native', 'TensorFlow Lite', 'Backend API', 'UI/UX Design', 'Field Testing'],
        skillContributors: [
          { id: 'sc1', userId: 'usr-007', userName: 'Nikhil Joshi', skillCategory: 'Technology', specificSkill: 'TensorFlow Lite Model Compression', level: 'Advanced', contributionType: 'Ongoing', commitment: '12h/week', duration: '5 Months', tasks: 'Quantising and pruning the MobileNetV3 model for on-device inference; benchmarking on Snapdragon 680 chipsets.', output: 'Compressed model <8MB with 91% mAP', status: 'APPROVED', timestamp: d(45), isLearning: false, availability: 'Medium', preferredCommunication: 'Slack' },
          { id: 'sc2', userId: 'usr-010', userName: 'Ananya Singh', skillCategory: 'Design', specificSkill: 'Mobile UI/UX Design', level: 'Advanced', contributionType: 'One-time', commitment: '20h total', duration: '3 Weeks', tasks: 'Designing the driver HUD, notification overlays, and onboarding flow for night-mode visibility.', output: 'Figma Design System + Handoff Files', status: 'COMPLETED', timestamp: d(60), completionNote: 'Delivered full design system. Exceptional quality.', isLearning: false, availability: 'Low', preferredCommunication: 'Email' }
        ],
        status: 'ACTIVE', reputationScore: 91, lastUpdate: d(5), updateFrequency: 'WEEKLY',
        milestones: [
          { id: 'm1a', title: 'Dataset & Model Training', description: 'Collect 50,000 labelled road images from Bangalore and Hyderabad; train MobileNetV3.', goal: '92%+ mAP on test set', deliverable: 'Trained model + evaluation report', timeWindow: '2 Months', status: 'COMPLETED', fundRelease: 12000, evidenceLink: 'https://github.com/saferoute-ai/model-eval' },
          { id: 'm1b', title: 'MVP App Launch (Android Beta)', description: 'Ship Android beta with real-time detection + crowd-alert push notifications.', goal: '500 beta installs, <200ms detection latency', deliverable: 'APK on Play Store Internal Track', timeWindow: '3 Months', status: 'ACTIVE', fundRelease: 18000 },
          { id: 'm1c', title: 'iOS Launch & Scale', description: 'Pass App Store review; scale backend for 10,000 DAU.', goal: 'App Store approval + 10k users', deliverable: 'Live on both stores', timeWindow: '4 Months', status: 'PENDING', fundRelease: 15000 }
        ],
        updates: [
          { id: 'upd1', timestamp: d(5), milestoneId: 'm1b', summary: 'Beta APK submitted to Play Store', done: 'Completed hazard detection pipeline integration; submitted beta to Play Store internal testing track with 200 testers enrolled.', changed: 'Switched from REST polling to WebSocket for real-time alert push — reduced latency from 800ms to 140ms.', blocked: 'Waiting for Play Store review approval (ETA 3 days).', evidence: ['https://saferoute.dev/beta-notes'] },
          { id: 'upd2', timestamp: d(19), milestoneId: 'm1a', summary: 'Model Training Complete — 93.2% mAP Achieved', done: 'Collected 54,000 labelled images; trained and evaluated MobileNetV3. Model achieves 93.2% mAP on night/rain conditions subset.', changed: 'Added data augmentation for monsoon rain conditions after early results showed 78% drop in wet road performance.', blocked: 'None currently.', evidence: ['https://github.com/saferoute-ai/model-eval/releases/v1.2'] }
        ],
        qa: [
          { id: 'qa1', userId: 'usr-002', userName: 'Priya Sharma', question: 'How does the app handle detection in heavy monsoon rain?', answer: 'We added a rain-augmentation dataset of 8,000 images and use histogram equalisation at inference time. Night + rain performance is now 88% mAP vs 61% before the fix.', timestamp: d(14) },
          { id: 'qa2', userId: 'usr-006', userName: 'Meera Iyer', question: 'Will there be an accessibility mode for drivers with colour-blindness?', answer: 'Yes — the UI uses shape + text alerts in addition to colour, and we\'re adding audio haptic patterns for each hazard type in Milestone 3.', timestamp: d(8) }
        ],
        auditHistory: [
          { id: 'aud1', action: 'PROJECT_START', timestamp: d(90), userId: 'usr-001', details: 'SafeRoute project launched and entered active status.' },
          { id: 'aud2', action: 'SKILL_APPROVED', timestamp: d(45), userId: 'usr-001', details: 'Nikhil Joshi approved as ML Contributor.' },
          { id: 'aud3', action: 'MILESTONE_COMPLETE', timestamp: d(20), userId: 'usr-001', details: 'Milestone M1 (Dataset & Model Training) verified and closed.' },
          { id: 'aud4', action: 'SKILL_COMPLETED', timestamp: d(15), userId: 'usr-001', details: 'Ananya Singh completed UI/UX design contribution.' }
        ],
        incentives: [
          { id: 'inc1', type: 'Monetary', title: 'ML Beta Bonus', description: '₹5,000 cash bonus upon shipping the production model under 8MB.', eligible: 'Skill', minContribution: '50h', deliveryTiming: 'After Milestone', unlockedAtMilestoneId: 'm1a', status: 'Delivered' },
          { id: 'inc2', type: 'Credit', title: 'Founding Contributor Badge', description: 'Permanent in-app credit + certificate of contribution.', eligible: 'Both', deliveryTiming: 'After Project', status: 'Upcoming' }
        ],
        hasIncentives: true
      },

      // ─── TECHNOLOGY 2 ────────────────────────────────────────────────────────
      {
        id: 'proj-tech-002',
        creatorId: 'usr-009', creatorName: 'Vikram Pillai',
        title: 'MediLink — Blockchain Patient Health Records',
        oneLineSummary: 'Permissioned blockchain for portable, patient-owned medical records.',
        category: 'Technology', projectType: 'TECH_PRODUCT',
        problem: 'Patients in India visit multiple hospitals and clinics over their lifetime, but records are siloed in paper or incompatible software systems. Misdiagnosis due to incomplete history causes 85,000+ preventable deaths annually.',
        solution: 'MediLink is a Hyperledger Fabric consortium blockchain where hospitals, labs, and pharmacies are nodes. Patients hold cryptographic keys to their records and grant time-limited access to any healthcare provider — without sharing raw data unless authorised.',
        stack: 'Hyperledger Fabric 2.5, Go (chaincode), React 18, Node.js, FHIR R4, PostgreSQL, Docker, Kubernetes on GKE',
        fundingGoal: 58000, fundingRaised: 22500,
        backerIds: ['usr-001', 'usr-003'],
        pendingAnchors: [],
        upiId: 'vikram.pillai@upi', upiDisplayName: 'MediLink Health',
        projectLinks: [
          { id: 'pl4', label: 'Technical Architecture', url: 'https://medilink.health/architecture', type: 'link' },
          { id: 'pl5', label: 'FHIR Compliance Docs', url: 'https://medilink.health/fhir', type: 'link' }
        ],
        contactEmail: 'vikram.pillai@example.com', duration: '14 Months',
        financialBreakdown: [
          { id: 'fb6', item: 'Hyperledger Network Setup (GKE)', amount: 18000, description: '3-org consortium setup with ordering service; 12 months hosting.', status: 'ALLOCATED' },
          { id: 'fb7', item: 'Smart Contract Development & Audit', amount: 16000, description: 'Chaincode development + external security audit.', status: 'ALLOCATED' },
          { id: 'fb8', item: 'Hospital Integration SDK', amount: 14000, description: 'FHIR R4 adapter for 3 major HIS vendors.', status: 'ESTIMATED' },
          { id: 'fb9', item: 'Patient Mobile App', amount: 10000, description: 'React Native app for key management and record viewing.', status: 'ESTIMATED' }
        ],
        skillsNeeded: ['Hyperledger/Blockchain', 'FHIR Integration', 'Mobile Dev', 'Security Audit', 'Healthcare Domain'],
        skillContributors: [
          { id: 'sc3', userId: 'usr-007', userName: 'Nikhil Joshi', skillCategory: 'Technology', specificSkill: 'AI Anomaly Detection for Prescriptions', level: 'Advanced', contributionType: 'Advisory', commitment: '6h/week', duration: '4 Months', tasks: 'Building an ML layer that flags unusual prescription patterns as a secondary safety check on the chain.', output: 'Prescription anomaly model integrated into chaincode', status: 'APPROVED', timestamp: d(30), isLearning: false, availability: 'Low', preferredCommunication: 'Slack' }
        ],
        status: 'ACTIVE', reputationScore: 88, lastUpdate: d(7), updateFrequency: 'BI-WEEKLY',
        milestones: [
          { id: 'm2a', title: 'Consortium Network Live', description: 'Deploy 3-org Hyperledger Fabric network on GKE with 4 peer nodes and ordering service.', goal: '99.9% uptime SLA; TLS verified', deliverable: 'Live network + monitoring dashboard', timeWindow: '3 Months', status: 'COMPLETED', fundRelease: 18000, evidenceLink: 'https://medilink.health/network-status' },
          { id: 'm2b', title: 'Chaincode v1 Audit', description: 'Deploy patient record and consent chaincode; pass external security audit.', goal: 'Zero critical findings in audit', deliverable: 'Audit report + deployed chaincode', timeWindow: '4 Months', status: 'ACTIVE', fundRelease: 22000 },
          { id: 'm2c', title: 'Hospital Pilot (3 sites)', description: 'Onboard Sahyadri Hospital, Ruby Hall, and KEM Pune onto the network.', goal: '1,000 patient records migrated', deliverable: 'Signed MoUs + migration report', timeWindow: '7 Months', status: 'PENDING', fundRelease: 18000 }
        ],
        updates: [
          { id: 'upd3', timestamp: d(7), milestoneId: 'm2b', summary: 'Chaincode deployed to staging; audit firm engaged', done: 'Patient record and consent chaincode deployed on staging network. Engaged Hacken for external smart contract audit.', changed: 'Moved from RSA-2048 to ECDSA P-256 for key generation after audit pre-check flagged performance.', blocked: 'Audit report ETA: 3 weeks.', evidence: [] }
        ],
        qa: [
          { id: 'qa3', userId: 'usr-001', userName: 'Rohan Mehta', question: 'How do you handle patients who lose their cryptographic keys?', answer: 'We implement a social recovery system — 3-of-5 trusted contacts (family + GP) can initiate key recovery with biometric verification. No single point of failure.', timestamp: d(12) }
        ],
        auditHistory: [
          { id: 'aud5', action: 'PROJECT_START', timestamp: d(80), userId: 'usr-009', details: 'MediLink project launched.' },
          { id: 'aud6', action: 'MILESTONE_COMPLETE', timestamp: d(30), userId: 'usr-009', details: 'Consortium Network live and verified.' }
        ],
        incentives: [
          { id: 'inc3', type: 'Credit', title: 'Security Partner Recognition', description: 'Named in official security acknowledgements and audit report.', eligible: 'Skill', deliveryTiming: 'After Project', status: 'Upcoming' }
        ],
        hasIncentives: true
      },

      // ─── SUSTAINABILITY 1 ────────────────────────────────────────────────────
      {
        id: 'proj-sustain-001',
        creatorId: 'usr-002', creatorName: 'Priya Sharma',
        title: 'SolarNet — Micro Solar Grids for Rural India',
        oneLineSummary: 'Off-grid solar microgrids powering 200+ households per village.',
        category: 'Sustainability', projectType: 'TECH_PRODUCT',
        problem: '300 million Indians still lack reliable electricity access. Extending the main grid to remote villages costs ₹8-12 lakh per km — economically unviable for communities under 500 households.',
        solution: 'SolarNet installs modular 10kWp community solar systems with lithium-iron-phosphate battery banks, smart load balancing, and a prepaid metering app for transparent usage billing. Each microgrid serves 60-80 households.',
        methodology: 'On-site solar resource assessment → community consent workshops → custom load forecasting → grid design in HOMER Pro → installation with TERI-certified partners → SCADA monitoring post-deployment.',
        fundingGoal: 65000, fundingRaised: 47000,
        backerIds: ['usr-001', 'usr-007', 'usr-006', 'usr-010'],
        pendingAnchors: [
          { id: 'pa2', userId: 'usr-004', userName: 'Aryan Kapoor', amount: 5000, timestamp: d(3), status: 'PENDING' }
        ],
        upiId: 'priya.sharma@upi', upiDisplayName: 'SolarNet Foundation',
        projectLinks: [
          { id: 'pl6', label: 'Live SCADA Dashboard', url: 'https://solarnet.in/dashboard', type: 'link' },
          { id: 'pl7', label: 'Village 1 Impact Report', url: 'https://solarnet.in/impact/village-1', type: 'link' }
        ],
        contactEmail: 'priya.sharma@example.com', duration: '18 Months',
        financialBreakdown: [
          { id: 'fb10', item: 'Solar Panels (10kWp × 3 sites)', amount: 24000, description: 'Mono-PERC panels, Tier-1 manufacturer.', status: 'ALLOCATED' },
          { id: 'fb11', item: 'LiFePO4 Battery Banks', amount: 18000, description: '50kWh storage per site, 10-year warranty.', status: 'ALLOCATED' },
          { id: 'fb12', item: 'Inverter + Smart Meter + SCADA', amount: 12000, description: 'Hybrid inverter, IoT meters, cloud monitoring.', status: 'ALLOCATED' },
          { id: 'fb13', item: 'Installation & Civil Works', amount: 8000, description: 'Mounting structures, wiring, safety inspections.', status: 'SPENT' },
          { id: 'fb14', item: 'Community Training & 2-Year Support', amount: 3000, description: 'Local operator training + remote monitoring contract.', status: 'ESTIMATED' }
        ],
        skillsNeeded: ['Electrical Engineering', 'SCADA/IoT', 'Community Outreach', 'Financial Modelling'],
        skillContributors: [
          { id: 'sc4', userId: 'usr-005', userName: 'Suresh Reddy', skillCategory: 'Technology', specificSkill: 'Embedded IoT for Smart Metering', level: 'Advanced', contributionType: 'One-time', commitment: '40h total', duration: '6 Weeks', tasks: 'Programming ESP32-based prepaid meter firmware with UPI payment webhook integration.', output: 'Open-source smart meter firmware (GitHub)', status: 'COMPLETED', timestamp: d(55), completionNote: 'Firmware delivered on time. Now used in all 3 sites.', isLearning: false, availability: 'Low', preferredCommunication: 'WhatsApp' },
          { id: 'sc5', userId: 'usr-008', userName: 'Shreya Das', skillCategory: 'Sustainability', specificSkill: 'Environmental Impact Assessment', level: 'Advanced', contributionType: 'Advisory', commitment: '4h/week', duration: '3 Months', tasks: 'Conducting EIA for 3 installation sites; filing necessary clearances with state pollution board.', output: 'Certified EIA reports for all 3 sites', status: 'APPROVED', timestamp: d(40), isLearning: false, availability: 'Medium', preferredCommunication: 'Email' }
        ],
        status: 'ACTIVE', reputationScore: 94, lastUpdate: d(4), updateFrequency: 'WEEKLY',
        milestones: [
          { id: 'm3a', title: 'Site 1 — Khedgaon Village (Maharashtra)', description: 'Install and commission 10kWp grid serving 65 households.', goal: '95% household uptime for 30 days post-install', deliverable: 'SCADA data + community sign-off', timeWindow: '4 Months', status: 'COMPLETED', fundRelease: 20000, evidenceLink: 'https://solarnet.in/impact/village-1' },
          { id: 'm3b', title: 'Site 2 — Nawapara Village (Chhattisgarh)', description: 'Install second microgrid; integrate with state DISCOM for surplus export.', goal: 'Grid live + DISCOM net-metering agreement', deliverable: 'Interconnection certificate', timeWindow: '5 Months', status: 'ACTIVE', fundRelease: 25000 },
          { id: 'm3c', title: 'Site 3 + Open-Source Kit Release', description: 'Third site commissioned; release full design files and BOM as open-source kit.', goal: 'GitHub release + 2 external replication attempts', deliverable: 'Open-source SolarNet Kit v1.0', timeWindow: '9 Months', status: 'PENDING', fundRelease: 20000 }
        ],
        updates: [
          { id: 'upd4', timestamp: d(4), milestoneId: 'm3b', summary: 'Nawapara site civil work complete', done: 'Foundation and mounting structures installed. Panel shipment arrives this Friday.', changed: 'Upgraded battery to 60kWh after community load survey showed higher evening demand.', blocked: 'Waiting for state DISCOM liaison officer approval for net-metering — follow-up filed.', evidence: ['https://solarnet.in/progress/nawapara-civil'] },
          { id: 'upd5', timestamp: d(18), milestoneId: 'm3a', summary: 'Khedgaon Village — 30-day Uptime Report: 97.3%', done: 'Village 1 at 97.3% uptime over 30 days. 63 households connected, prepaid meter app active.', changed: 'Installed surge protection after one inverter fault in week 2.', blocked: 'None.', evidence: ['https://solarnet.in/impact/village-1/30day'] }
        ],
        qa: [
          { id: 'qa4', userId: 'usr-007', userName: 'Nikhil Joshi', question: 'Is the SCADA data open for researchers to access?', answer: 'Yes — anonymised 15-minute interval data for all live sites is published at solarnet.in/opendata under CC BY 4.0 license.', timestamp: d(10) }
        ],
        auditHistory: [
          { id: 'aud7', action: 'PROJECT_START', timestamp: d(120), userId: 'usr-002', details: 'SolarNet project launched.' },
          { id: 'aud8', action: 'SKILL_COMPLETED', timestamp: d(50), userId: 'usr-002', details: 'Suresh Reddy completed smart meter firmware contribution.' },
          { id: 'aud9', action: 'MILESTONE_COMPLETE', timestamp: d(20), userId: 'usr-002', details: 'Khedgaon Village (Site 1) milestone verified and closed.' }
        ],
        incentives: [
          { id: 'inc4', type: 'Credit', title: 'Village Power Pioneer', description: 'Name on the physical plaque installed at each village grid site.', eligible: 'Both', deliveryTiming: 'After Milestone', unlockedAtMilestoneId: 'm3a', status: 'Unlocked' }
        ],
        hasIncentives: true
      },

      // ─── SUSTAINABILITY 2 ────────────────────────────────────────────────────
      {
        id: 'proj-sustain-002',
        creatorId: 'usr-008', creatorName: 'Shreya Das',
        title: 'CleanAir — Open IoT Air Quality Network',
        oneLineSummary: 'Citizen-built PM2.5/CO2 sensor network with free real-time AQI maps.',
        category: 'Sustainability', projectType: 'TECH_PRODUCT',
        problem: 'India\'s official air quality monitoring network has only 800 stations for 1.4 billion people. Entire tier-2 cities like Bhopal operate with zero validated AQI data, leaving residents with no basis for health decisions.',
        solution: 'CleanAir deploys low-cost (₹1,200/unit) ESP32-based sensors measuring PM1/PM2.5/PM10, CO2, TVOC, and temperature/humidity. Data streams via MQTT to InfluxDB and visualises on a public Grafana dashboard with 5-minute refresh.',
        stack: 'ESP32-C3, Sensirion SPS30 (PM), Sensirion SCD41 (CO2), MQTT + Mosquitto, InfluxDB 2.0, Grafana 10, Python (calibration), FastAPI',
        fundingGoal: 32000, fundingRaised: 32000,
        backerIds: ['usr-001', 'usr-002', 'usr-005', 'usr-009', 'usr-003'],
        pendingAnchors: [],
        upiId: 'shreya.das@upi', upiDisplayName: 'CleanAir Project',
        projectLinks: [
          { id: 'pl8', label: 'Live AQI Map — Bhopal', url: 'https://cleanair.in/map', type: 'link' },
          { id: 'pl9', label: 'Hardware Build Guide', url: 'https://github.com/cleanair-in/sensor', type: 'link' },
          { id: 'pl10', label: 'Open Dataset (CC BY)', url: 'https://cleanair.in/opendata', type: 'link' }
        ],
        contactEmail: 'shreya.das@example.com', duration: '12 Months',
        financialBreakdown: [
          { id: 'fb15', item: 'Sensor Hardware (150 units)', amount: 18000, description: 'ESP32 + Sensirion PM + CO2 sensors + enclosures.', status: 'SPENT' },
          { id: 'fb16', item: 'Server & Cloud Infrastructure', amount: 6000, description: 'InfluxDB cloud + Grafana + MQTT broker; 12 months.', status: 'SPENT' },
          { id: 'fb17', item: 'Calibration Lab Testing', amount: 4000, description: 'Cross-calibration against CPCB reference stations in Bhopal.', status: 'SPENT' },
          { id: 'fb18', item: 'Community Workshops & Installation Support', amount: 4000, description: 'Training 50 citizen-volunteers to install and maintain units.', status: 'ALLOCATED' }
        ],
        skillsNeeded: ['Embedded Firmware', 'Data Visualisation', 'Environmental Science'],
        skillContributors: [
          { id: 'sc6', userId: 'usr-007', userName: 'Nikhil Joshi', skillCategory: 'Technology', specificSkill: 'ML-based Sensor Drift Correction', level: 'Advanced', contributionType: 'One-time', commitment: '30h total', duration: '1 Month', tasks: 'Training a light LSTM model to detect and correct sensor drift automatically, using reference station data.', output: 'ONNX drift-correction model deployed to server pipeline', status: 'COMPLETED', timestamp: d(70), completionNote: 'Delivered ahead of schedule. Drift correction improved accuracy by 18%.', isLearning: false, availability: 'Low', preferredCommunication: 'GitHub Issues' }
        ],
        status: 'ACTIVE', reputationScore: 96, lastUpdate: d(3), updateFrequency: 'WEEKLY',
        milestones: [
          { id: 'm4a', title: 'Phase 1 — 50 Sensors Live (Bhopal)', description: 'Deploy and calibrate 50 sensors across 12 zones in Bhopal; validate against CPCB station.', goal: 'PM2.5 correlation r² > 0.92 vs CPCB reference', deliverable: 'Calibration report + live map', timeWindow: '3 Months', status: 'COMPLETED', fundRelease: 12000, evidenceLink: 'https://cleanair.in/calibration-report' },
          { id: 'm4b', title: 'Phase 2 — 100 Additional Sensors + Indore Expansion', description: 'Scale to 150 total sensors; expand to Indore; open public API.', goal: '150 live sensors, public API launching', deliverable: 'Public REST API + Indore coverage map', timeWindow: '5 Months', status: 'ACTIVE', fundRelease: 14000 },
          { id: 'm4c', title: 'Phase 3 — Open Replication Kit', description: 'Publish complete build guide + BOM so any city can replicate the network.', goal: '3 external cities start replication', deliverable: 'GitHub release v2.0 + documentation site', timeWindow: '4 Months', status: 'PENDING', fundRelease: 6000 }
        ],
        updates: [
          { id: 'upd6', timestamp: d(3), milestoneId: 'm4b', summary: '140 sensors now live; Indore deployment begins', done: '140 of 150 sensors live and transmitting. Indore team onboarded, first 20 units installed in Vijay Nagar.', changed: 'Switched MQTT broker to HiveMQ cloud for better reliability (Mosquitto had uptime issues at scale).', blocked: 'Awaiting 10 replacement units for sensors with corrupted firmware.', evidence: ['https://cleanair.in/map'] }
        ],
        qa: [
          { id: 'qa5', userId: 'usr-002', userName: 'Priya Sharma', question: 'How accurate are these sensors vs CPCB reference instruments?', answer: 'Phase 1 calibration shows PM2.5 Pearson r = 0.94 and r² = 0.93 against the Bhopal CPCB Beta Attenuation Monitor. Full calibration methodology published at cleanair.in/calibration-report.', timestamp: d(25) }
        ],
        auditHistory: [
          { id: 'aud10', action: 'PROJECT_START', timestamp: d(95), userId: 'usr-008', details: 'CleanAir project launched.' },
          { id: 'aud11', action: 'MILESTONE_COMPLETE', timestamp: d(35), userId: 'usr-008', details: 'Phase 1 (50 sensors calibrated) milestone verified.' },
          { id: 'aud12', action: 'SKILL_COMPLETED', timestamp: d(68), userId: 'usr-008', details: 'Nikhil Joshi completed ML drift correction model.' }
        ],
        incentives: [
          { id: 'inc5', type: 'Credit', title: 'Data Pioneer Badge', description: 'Recognised as founding data contributor on the open dataset.', eligible: 'Both', deliveryTiming: 'After Milestone', unlockedAtMilestoneId: 'm4a', status: 'Delivered' }
        ],
        hasIncentives: true
      },

      // ─── SOCIAL IMPACT 1 ─────────────────────────────────────────────────────
      {
        id: 'proj-social-001',
        creatorId: 'usr-003', creatorName: 'Kavya Nair',
        title: 'LegalEase — AI Legal Aid for Every Indian',
        oneLineSummary: 'Free AI-powered legal guidance in 22 languages for underrepresented communities.',
        category: 'Social Impact', projectType: 'SOCIAL_IMPACT',
        problem: 'India has 1 lawyer per 1,000 citizens, and most rural and low-income families cannot afford even a consultation. FIRs go unfiled, consumer rights go unasserted, and workers face exploitation with no recourse.',
        solution: 'LegalEase is a multilingual conversational AI trained on 12 years of Supreme Court and High Court judgments, NCLT rulings, and constitutional law. Users describe their situation in Hindi, Tamil, Bengali or 19 other languages and receive a plain-language explanation of their rights, relevant sections, and a step-by-step action guide.',
        methodology: 'Fine-tuned LLaMA 3 70B on 2.3M curated legal documents. Output reviewed monthly by a panel of 12 volunteer lawyers. All advice is explicitly non-binding with escalation pathways to free legal aid clinics.',
        fundingGoal: 38000, fundingRaised: 38000,
        backerIds: ['usr-001', 'usr-002', 'usr-005', 'usr-007', 'usr-009'],
        pendingAnchors: [],
        upiId: 'kavya.nair@upi', upiDisplayName: 'LegalEase Foundation',
        projectLinks: [
          { id: 'pl11', label: 'Live App (Web)', url: 'https://legalease.in', type: 'link' },
          { id: 'pl12', label: 'Impact Report — Year 1', url: 'https://legalease.in/impact', type: 'link' }
        ],
        contactEmail: 'kavya.nair@example.com', duration: '12 Months',
        financialBreakdown: [
          { id: 'fb19', item: 'LLM Fine-Tuning (GPU Cloud)', amount: 14000, description: 'A100 GPU-hours for LLaMA fine-tuning on legal corpus.', status: 'SPENT' },
          { id: 'fb20', item: 'Legal Review Panel (Year 1)', amount: 10000, description: 'Honorarium for 12 volunteer lawyers reviewing outputs quarterly.', status: 'SPENT' },
          { id: 'fb21', item: 'Web + WhatsApp Bot Development', amount: 8000, description: 'React frontend + Twilio WhatsApp integration.', status: 'SPENT' },
          { id: 'fb22', item: 'Translation & Language QA', amount: 6000, description: 'Professional review of outputs in 22 Scheduled Languages.', status: 'ALLOCATED' }
        ],
        skillsNeeded: ['NLP/LLM', 'UI/UX', 'Language QA', 'Legal Domain'],
        skillContributors: [
          { id: 'sc7', userId: 'usr-007', userName: 'Nikhil Joshi', skillCategory: 'Technology', specificSkill: 'LLM Fine-Tuning & RLHF', level: 'Advanced', contributionType: 'Ongoing', commitment: '15h/week', duration: '6 Months', tasks: 'Running LoRA fine-tuning runs on legal corpus; setting up RLHF feedback loop with lawyer panel.', output: 'LegalEase-LLaMA v2 — 18% better citation accuracy', status: 'COMPLETED', timestamp: d(80), completionNote: 'Outstanding contribution. Model now beats baseline by 22% on legal accuracy benchmarks.', isLearning: false, availability: 'Medium', preferredCommunication: 'Slack' },
          { id: 'sc8', userId: 'usr-010', userName: 'Ananya Singh', skillCategory: 'Design', specificSkill: 'Accessible UI for Low-Literacy Users', level: 'Advanced', contributionType: 'One-time', commitment: '25h total', duration: '1 Month', tasks: 'Redesigning the chat interface for users with low digital literacy — icon-heavy, voice-first, WhatsApp-native flow.', output: 'New UI shipped — 40% increase in session completion', status: 'COMPLETED', timestamp: d(70), completionNote: 'UI redesign directly improved retention metrics.', isLearning: false, availability: 'Low', preferredCommunication: 'Email' }
        ],
        status: 'ACTIVE', reputationScore: 97, lastUpdate: d(2), updateFrequency: 'WEEKLY',
        milestones: [
          { id: 'm5a', title: 'Model v1 + Hindi/English Launch', description: 'Ship LegalEase chatbot covering constitutional rights, consumer law, and family law in Hindi and English.', goal: '1,000 users in first month; lawyer panel approval', deliverable: 'Live web app + 3-month impact data', timeWindow: '3 Months', status: 'COMPLETED', fundRelease: 14000, evidenceLink: 'https://legalease.in/impact/q1' },
          { id: 'm5b', title: '22-Language Expansion + WhatsApp Bot', description: 'All 22 Scheduled Languages live; WhatsApp integration for feature phone users.', goal: '10,000 active users; 22 languages validated', deliverable: 'WhatsApp bot live + language QA certificates', timeWindow: '5 Months', status: 'ACTIVE', fundRelease: 18000 },
          { id: 'm5c', title: 'API for NGO Partners + Free Legal Clinic Referral Network', description: 'Open API for NGOs to embed LegalEase + referral system to 200 free legal aid clinics.', goal: '20 NGO integrations; 200 clinic referrals', deliverable: 'API docs + referral dashboard', timeWindow: '4 Months', status: 'PENDING', fundRelease: 6000 }
        ],
        updates: [
          { id: 'upd7', timestamp: d(2), milestoneId: 'm5b', summary: '18 languages live; WhatsApp bot processes 800 queries/day', done: '18 of 22 languages now live and lawyer-reviewed. WhatsApp bot launched — currently 800 queries/day with 72% positive feedback.', changed: 'Added audio response for visually impaired users after accessibility audit.', blocked: 'Odia and Maithili language QA still pending (ETA 10 days).', evidence: ['https://legalease.in/impact/q2'] }
        ],
        qa: [
          { id: 'qa6', userId: 'usr-009', userName: 'Vikram Pillai', question: 'What data privacy protections are in place for user queries?', answer: 'All queries are anonymised before reaching the model. We store no PII — only anonymised query categories for improvement. System is compliant with IT Act 2000 and the new DPDP Act 2023.', timestamp: d(15) }
        ],
        auditHistory: [
          { id: 'aud13', action: 'PROJECT_START', timestamp: d(110), userId: 'usr-003', details: 'LegalEase project launched.' },
          { id: 'aud14', action: 'MILESTONE_COMPLETE', timestamp: d(60), userId: 'usr-003', details: 'Model v1 + Hindi/English milestone completed and verified.' },
          { id: 'aud15', action: 'SKILL_COMPLETED', timestamp: d(78), userId: 'usr-003', details: 'Nikhil Joshi completed LLM fine-tuning contribution.' },
          { id: 'aud16', action: 'SKILL_COMPLETED', timestamp: d(68), userId: 'usr-003', details: 'Ananya Singh completed UI redesign contribution.' }
        ],
        incentives: [
          { id: 'inc6', type: 'Credit', title: 'Justice Architect Badge', description: 'Permanent recognition in the About page and annual impact report.', eligible: 'Both', deliveryTiming: 'After Project', status: 'Upcoming' },
          { id: 'inc7', type: 'Monetary', title: 'NLP Pioneer Bonus', description: '₹8,000 bonus for ML contributor upon reaching 90% accuracy benchmark.', eligible: 'Skill', minContribution: '100h', deliveryTiming: 'After Milestone', unlockedAtMilestoneId: 'm5a', status: 'Delivered' }
        ],
        hasIncentives: true
      },

      // ─── SOCIAL IMPACT 2 ─────────────────────────────────────────────────────
      {
        id: 'proj-social-002',
        creatorId: 'usr-003', creatorName: 'Kavya Nair',
        title: 'SilentVoice — Indian Sign Language Learning App',
        oneLineSummary: 'Gamified ISL learning with real-time hand-gesture feedback for families of Deaf children.',
        category: 'Social Impact', projectType: 'SOCIAL_IMPACT',
        problem: '18 million Deaf and hard-of-hearing Indians rely on Indian Sign Language. But 90% of their hearing family members never learn ISL — creating devastating communication isolation at home.',
        solution: 'SilentVoice teaches ISL through short gamified lessons and uses device camera + MediaPipe Hands to give instant feedback on sign accuracy. Parents and siblings can practise in 5-minute daily sessions and track each other\'s progress.',
        stack: 'Flutter 3.22, MediaPipe Hands, TensorFlow Lite, Firebase Firestore, Flask API',
        fundingGoal: 25000, fundingRaised: 9500,
        backerIds: ['usr-006', 'usr-002'],
        pendingAnchors: [],
        upiId: 'kavya.nair@upi', upiDisplayName: 'SilentVoice',
        projectLinks: [
          { id: 'pl13', label: 'Demo Video', url: 'https://youtu.be/silentvoice-demo', type: 'link' }
        ],
        contactEmail: 'kavya.nair@example.com', duration: '10 Months',
        financialBreakdown: [
          { id: 'fb23', item: 'ISL Dataset Creation', amount: 10000, description: 'Recording 500 ISL signs with Deaf community volunteers; 5 signers per sign.', status: 'ALLOCATED' },
          { id: 'fb24', item: 'Flutter App Development', amount: 9000, description: 'iOS + Android app with gamification engine.', status: 'ESTIMATED' },
          { id: 'fb25', item: 'Hand Gesture Model Training', amount: 6000, description: 'MediaPipe Hands + custom classifier for 500-sign vocabulary.', status: 'ESTIMATED' }
        ],
        skillsNeeded: ['Flutter/Mobile Dev', 'Computer Vision', 'ISL Domain Expert', 'Gamification Design'],
        skillContributors: [
          { id: 'sc9', userId: 'usr-006', userName: 'Meera Iyer', skillCategory: 'Education', specificSkill: 'Inclusive Pedagogy & Curriculum', level: 'Advanced', contributionType: 'Advisory', commitment: '5h/week', duration: '4 Months', tasks: 'Designing the lesson sequence using evidence-based SLA methods adapted for sign language; reviewing content for pedagogical accuracy.', output: 'Complete 60-lesson curriculum framework', status: 'APPROVED', timestamp: d(20), isLearning: false, availability: 'Medium', preferredCommunication: 'Email' }
        ],
        status: 'ACTIVE', reputationScore: 82, lastUpdate: d(10), updateFrequency: 'BI-WEEKLY',
        milestones: [
          { id: 'm6a', title: 'ISL Dataset + Gesture Model', description: 'Record 500-sign ISL dataset; train and validate hand gesture classifier.', goal: '95% accuracy on 500-sign vocabulary', deliverable: 'Open dataset (Zenodo) + model weights', timeWindow: '4 Months', status: 'ACTIVE', fundRelease: 10000 },
          { id: 'm6b', title: 'Flutter App MVP (50 lessons)', description: 'Ship Android beta with 50 lessons + real-time feedback + progress tracking.', goal: 'Beta with 200 families; 4.2+ stars', deliverable: 'APK + user feedback report', timeWindow: '4 Months', status: 'PENDING', fundRelease: 10000 },
          { id: 'm6c', title: 'iOS + Expansion to 500 Signs', description: 'iOS release + expand to full 500-sign vocabulary.', goal: 'Both platforms live; 2,000 active families', deliverable: 'App Store listing + retention data', timeWindow: '2 Months', status: 'PENDING', fundRelease: 5000 }
        ],
        updates: [
          { id: 'upd8', timestamp: d(10), milestoneId: 'm6a', summary: 'Dataset recording at 40% — 210 of 500 signs captured', done: 'Partnered with Deaf Association of Delhi. 210 signs recorded across 5 Deaf volunteer signers.', changed: 'Switched recording setup to green-screen for background invariance in training data.', blocked: 'Volunteer scheduling — need 3 more recording sessions.', evidence: [] }
        ],
        qa: [
          { id: 'qa7', userId: 'usr-006', userName: 'Meera Iyer', question: 'Will the app work offline for families in areas with poor connectivity?', answer: 'Yes — the gesture model runs entirely on-device (TFLite). Only progress sync requires internet. Offline mode stores last 20 lessons locally.', timestamp: d(18) }
        ],
        auditHistory: [
          { id: 'aud17', action: 'PROJECT_START', timestamp: d(50), userId: 'usr-003', details: 'SilentVoice project launched.' },
          { id: 'aud18', action: 'SKILL_APPROVED', timestamp: d(20), userId: 'usr-003', details: 'Meera Iyer approved as Curriculum Advisor.' }
        ],
        incentives: [],
        hasIncentives: false
      },

      // ─── ARTS 1 ──────────────────────────────────────────────────────────────
      {
        id: 'proj-arts-001',
        creatorId: 'usr-004', creatorName: 'Aryan Kapoor',
        title: 'FolkArt Digital Archive — Preserving Endangered Indian Art',
        oneLineSummary: 'Photogrammetry-based 3D archive of 5,000 vanishing folk art artefacts.',
        category: 'Arts', projectType: 'CREATIVE',
        problem: 'Over 60 Indian folk art traditions are critically endangered. Master artisans are ageing with no apprentices, and artefacts decay in inadequate storage. Once a tradition dies, it cannot be revived.',
        solution: 'We conduct field expeditions to tribal communities in Rajasthan, Odisha, and Chhattisgarh with photogrammetry rigs and conduct detailed interviews with master artists. Each artefact gets a 4K texture + 3D mesh, a rich metadata record, and a video of the artist demonstrating the technique. Everything is published under Creative Commons on a public web archive.',
        methodology: 'Pre-expedition cultural research → community consent and fair compensation agreements → on-site photogrammetry capture (Metashape) → post-processing in Blender → metadata entry → web archive upload → peer review by cultural anthropologists.',
        fundingGoal: 22000, fundingRaised: 14000,
        backerIds: ['usr-002', 'usr-010', 'usr-009'],
        pendingAnchors: [
          { id: 'pa3', userId: 'usr-007', userName: 'Nikhil Joshi', amount: 2000, timestamp: d(1), status: 'PENDING' }
        ],
        upiId: 'aryan.kapoor@upi', upiDisplayName: 'FolkArt Archive',
        projectLinks: [
          { id: 'pl14', label: 'Live Archive', url: 'https://folkartarchive.in', type: 'link' },
          { id: 'pl15', label: 'Sample 3D Model (Sketchfab)', url: 'https://sketchfab.com/folkartarchive', type: 'link' }
        ],
        contactEmail: 'aryan.kapoor@example.com', duration: '18 Months',
        financialBreakdown: [
          { id: 'fb26', item: 'Photogrammetry Equipment', amount: 7000, description: 'DJI Mavic 3 + Canon EOS R6 + photogrammetry software licence.', status: 'SPENT' },
          { id: 'fb27', item: 'Field Expeditions (6 districts)', amount: 6000, description: 'Travel, accommodation, and local guide fees for 6 expeditions.', status: 'ALLOCATED' },
          { id: 'fb28', item: 'Artist Compensation & Community Gifts', amount: 4000, description: 'Fair payment to participating artists + community contribution.', status: 'ALLOCATED' },
          { id: 'fb29', item: 'Web Archive Development & Hosting', amount: 5000, description: 'Next.js archive site + DigitalOcean Spaces + CDN; 3 years.', status: 'ESTIMATED' }
        ],
        skillsNeeded: ['3D Modelling/Blender', 'Web Development', 'Cultural Anthropology', 'Photography'],
        skillContributors: [
          { id: 'sc10', userId: 'usr-010', userName: 'Ananya Singh', skillCategory: 'Design', specificSkill: 'Archive Website UI Design', level: 'Advanced', contributionType: 'One-time', commitment: '20h total', duration: '3 Weeks', tasks: 'Designing the public archive browsing experience — search, filtering by region/tradition/material, and artefact detail pages.', output: 'Figma prototype + design handoff', status: 'APPROVED', timestamp: d(25), isLearning: false, availability: 'Low', preferredCommunication: 'Figma Comments' }
        ],
        status: 'ACTIVE', reputationScore: 85, lastUpdate: d(9), updateFrequency: 'BI-WEEKLY',
        milestones: [
          { id: 'm7a', title: 'Rajasthan Expedition — 400 Artefacts', description: 'Capture and publish 400 artefacts from Jaipur Blue Pottery, Phad Painting, and Kathputli traditions.', goal: '400 artefacts live on archive', deliverable: 'Archive entries + artist video library', timeWindow: '5 Months', status: 'COMPLETED', fundRelease: 8000, evidenceLink: 'https://folkartarchive.in/region/rajasthan' },
          { id: 'm7b', title: 'Odisha Expedition — 500 Artefacts', description: 'Pattachitra, Dokra metalcraft, and Palm Leaf engraving traditions.', goal: '500 artefacts + 3 tradition documentaries', deliverable: 'Archive entries + short films on YouTube (CC)', timeWindow: '6 Months', status: 'ACTIVE', fundRelease: 8000 },
          { id: 'm7c', title: 'Chhattisgarh + Archive v2.0 Launch', description: 'Bastar Dhokra and Gond painting; launch redesigned archive with 3D viewer.', goal: '1,400 total artefacts; 3D viewer live', deliverable: 'Archive v2.0 public launch', timeWindow: '7 Months', status: 'PENDING', fundRelease: 6000 }
        ],
        updates: [
          { id: 'upd9', timestamp: d(9), milestoneId: 'm7b', summary: 'Odisha expedition begins — Raghurajpur village', done: 'Arrived in Raghurajpur. Met 8 Pattachitra masters. First 60 artefacts captured and processed.', changed: 'Added oral history audio recordings to each artefact page after feedback from archive users.', blocked: 'One Dokra artisan community requesting legal clarity on copyright — consulting our advisor.', evidence: ['https://folkartarchive.in/region/odisha'] }
        ],
        qa: [
          { id: 'qa8', userId: 'usr-002', userName: 'Priya Sharma', question: 'Do the artisans receive royalties when their work is used commercially?', answer: 'Yes. Our CC BY-NC licence prevents commercial use without permission. We\'re also building a "Buy from Artist" direct marketplace where 90% of revenue goes to the artist family.', timestamp: d(20) }
        ],
        auditHistory: [
          { id: 'aud19', action: 'PROJECT_START', timestamp: d(100), userId: 'usr-004', details: 'FolkArt Archive project launched.' },
          { id: 'aud20', action: 'MILESTONE_COMPLETE', timestamp: d(30), userId: 'usr-004', details: 'Rajasthan expedition milestone completed — 427 artefacts published.' },
          { id: 'aud21', action: 'SKILL_APPROVED', timestamp: d(25), userId: 'usr-004', details: 'Ananya Singh approved as Archive UI designer.' }
        ],
        incentives: [
          { id: 'inc8', type: 'Credit', title: 'Cultural Custodian Badge', description: 'Named contributor on every artefact page from your sponsored expedition.', eligible: 'Both', deliveryTiming: 'After Milestone', unlockedAtMilestoneId: 'm7a', status: 'Unlocked' }
        ],
        hasIncentives: true
      },

      // ─── ARTS 2 ──────────────────────────────────────────────────────────────
      {
        id: 'proj-arts-002',
        creatorId: 'usr-010', creatorName: 'Ananya Singh',
        title: 'SoundScape — Indie Artist Incubator',
        oneLineSummary: 'Fully-funded studio, mentorship, and distribution for 30 indie musicians.',
        category: 'Arts', projectType: 'CREATIVE',
        problem: 'Exceptional indie musicians in tier-2 cities lack access to professional recording, production mentorship, and distribution pipelines. Most debut releases are self-recorded on phones and never find an audience.',
        solution: 'SoundScape runs two annual cohorts of 15 artists each. Artists get 40 studio hours, one-on-one production mentorship, graphic design for their release, placement on curated playlists, and PR support. 100% of streaming royalties go to the artist.',
        fundingGoal: 18000, fundingRaised: 18000,
        backerIds: ['usr-001', 'usr-003', 'usr-004', 'usr-005', 'usr-006', 'usr-008'],
        pendingAnchors: [],
        upiId: 'ananya.singh@upi', upiDisplayName: 'SoundScape Kolkata',
        projectLinks: [
          { id: 'pl16', label: 'Cohort 1 Releases (Spotify)', url: 'https://open.spotify.com/soundscape-cohort1', type: 'link' },
          { id: 'pl17', label: 'SoundScape Website', url: 'https://soundscape.co.in', type: 'link' }
        ],
        contactEmail: 'ananya.singh@example.com', duration: '12 Months',
        financialBreakdown: [
          { id: 'fb30', item: 'Studio Equipment & Acoustic Treatment', amount: 7000, description: 'Focusrite interface, Yamaha monitors, acoustic panels, mic collection.', status: 'SPENT' },
          { id: 'fb31', item: 'Mentorship Stipends', amount: 5000, description: 'Honorarium for 3 senior producers across 2 cohorts.', status: 'SPENT' },
          { id: 'fb32', item: 'Distribution & PR (2 cohorts)', amount: 4000, description: 'DistroKid fees, press kit design, playlist pitching service.', status: 'SPENT' },
          { id: 'fb33', item: 'Cohort 2 Operations', amount: 2000, description: 'Utilities, refreshments, printing for Cohort 2.', status: 'ALLOCATED' }
        ],
        skillsNeeded: ['Music Production', 'Audio Mastering'],
        skillContributors: [
          { id: 'sc11', userId: 'usr-004', userName: 'Aryan Kapoor', skillCategory: 'Arts', specificSkill: 'Album Artwork & Visual Identity', level: 'Advanced', contributionType: 'Ongoing', commitment: '8h/cohort', duration: 'Ongoing', tasks: 'Designing album artwork, press photos, and social media visual kits for each artist release.', output: '30 complete artist visual identities', status: 'APPROVED', timestamp: d(60), isLearning: false, availability: 'Medium', preferredCommunication: 'Instagram DM' }
        ],
        status: 'COMPLETED', reputationScore: 95, lastUpdate: d(15), updateFrequency: 'MONTHLY',
        milestones: [
          { id: 'm8a', title: 'Studio Setup + Cohort 1 Launch', description: 'Fit-out studio in Kolkata\'s Gariahat area; launch Cohort 1 with 15 artists.', goal: '15 artists onboarded; studio operational', deliverable: 'Studio photos + Cohort 1 roster announcement', timeWindow: '2 Months', status: 'COMPLETED', fundRelease: 8000, evidenceLink: 'https://soundscape.co.in/cohort-1' },
          { id: 'm8b', title: 'Cohort 1 Releases — 15 EPs Live', description: 'All 15 Cohort 1 artists release their debut EPs with professional production.', goal: '15 EPs on Spotify/Apple Music; 50k total streams', deliverable: 'Streaming links + aggregate analytics', timeWindow: '5 Months', status: 'COMPLETED', fundRelease: 6000, evidenceLink: 'https://open.spotify.com/soundscape-cohort1' },
          { id: 'm8c', title: 'Cohort 2 Complete + Sustainability Model', description: 'Cohort 2 releases; launch paid membership model to self-fund future cohorts.', goal: 'All releases live; membership model operational', deliverable: 'Cohort 2 EPs + membership platform', timeWindow: '5 Months', status: 'COMPLETED', fundRelease: 4000 }
        ],
        updates: [
          { id: 'upd10', timestamp: d(15), milestoneId: 'm8c', summary: 'Project Complete — 31 artists, 180k streams, self-sustaining', done: 'Cohort 2 all 16 EPs released (one extra artist added). Total streams: 184,000. Membership model live with 120 paid members — enough to fund Cohort 3 independently.', changed: 'Extended Cohort 2 by 3 weeks to give 2 artists extra mastering time.', blocked: 'None — project successfully completed.', evidence: ['https://soundscape.co.in/impact'] }
        ],
        qa: [],
        auditHistory: [
          { id: 'aud22', action: 'PROJECT_START', timestamp: d(180), userId: 'usr-010', details: 'SoundScape project launched.' },
          { id: 'aud23', action: 'MILESTONE_COMPLETE', timestamp: d(120), userId: 'usr-010', details: 'Studio setup and Cohort 1 launch complete.' },
          { id: 'aud24', action: 'MILESTONE_COMPLETE', timestamp: d(60), userId: 'usr-010', details: 'Cohort 1 — 15 EPs released.' },
          { id: 'aud25', action: 'PROJECT_CLOSED', timestamp: d(15), userId: 'usr-010', details: 'SoundScape project successfully completed — self-sustaining model launched.' }
        ],
        incentives: [],
        hasIncentives: false
      },

      // ─── AGRICULTURE 1 ───────────────────────────────────────────────────────
      {
        id: 'proj-agri-001',
        creatorId: 'usr-005', creatorName: 'Suresh Reddy',
        title: 'CropGuard — AI Drone Pest & Disease Detection',
        oneLineSummary: 'Drone-mounted computer vision that detects crop disease 3 weeks before visible symptoms.',
        category: 'Agriculture', projectType: 'TECH_PRODUCT',
        problem: 'Pest and disease outbreaks destroy 20-40% of Indian crop yield annually. By the time symptoms are visible to the naked eye, 60% of the crop is already lost. Farmers spend ₹12,000 crore annually on preventive pesticide — most of it unnecessary.',
        solution: 'CropGuard mounts a multispectral camera on a DJI Agras drone. A custom-trained ResNet50 model analyses NDVI and NDRE spectral data to detect early-stage fungal and bacterial disease signatures invisible to the human eye. Farmers get a GPS-tagged risk heatmap within 2 hours of a flight.',
        stack: 'DJI Agras T40, MicaSense RedEdge-MX, PyTorch + ResNet50, FastAPI, PostGIS, React dashboard, AWS S3 + Lambda',
        fundingGoal: 52000, fundingRaised: 35000,
        backerIds: ['usr-002', 'usr-001', 'usr-008'],
        pendingAnchors: [
          { id: 'pa4', userId: 'usr-003', userName: 'Kavya Nair', amount: 4000, timestamp: d(4), status: 'PENDING' }
        ],
        upiId: 'suresh.reddy@upi', upiDisplayName: 'CropGuard Agri',
        projectLinks: [
          { id: 'pl18', label: 'Demo Flight — Paddy Field', url: 'https://youtu.be/cropguard-demo', type: 'link' },
          { id: 'pl19', label: 'Research Paper (Preprint)', url: 'https://arxiv.org/cropguard', type: 'link' }
        ],
        contactEmail: 'suresh.reddy@example.com', duration: '12 Months',
        financialBreakdown: [
          { id: 'fb34', item: 'DJI Agras T40 Drone + MicaSense Camera', amount: 24000, description: 'Agricultural drone + multispectral imaging payload.', status: 'SPENT' },
          { id: 'fb35', item: 'ML Training Infrastructure', amount: 8000, description: 'GPU hours for training on 120,000 labelled crop images.', status: 'SPENT' },
          { id: 'fb36', item: 'Field Deployment & Farmer Training (Season 1)', amount: 10000, description: 'Technician deployment to 30 farms; farmer app training.', status: 'ALLOCATED' },
          { id: 'fb37', item: 'Dashboard & Reporting System', amount: 10000, description: 'React + PostGIS heatmap dashboard for farmer and agronomist use.', status: 'ESTIMATED' }
        ],
        skillsNeeded: ['Computer Vision / PyTorch', 'Drone Operations', 'Agronomy', 'Mobile App Dev'],
        skillContributors: [
          { id: 'sc12', userId: 'usr-007', userName: 'Nikhil Joshi', skillCategory: 'Technology', specificSkill: 'Multispectral Image Analysis & ResNet Training', level: 'Advanced', contributionType: 'Ongoing', commitment: '10h/week', duration: '5 Months', tasks: 'Building and training multispectral ResNet50 model on paddy/wheat/cotton disease dataset; deploying to edge inference on Jetson Nano.', output: 'Model at 89% F1-score; Jetson deployment guide', status: 'APPROVED', timestamp: d(50), isLearning: false, availability: 'Medium', preferredCommunication: 'Slack' }
        ],
        status: 'ACTIVE', reputationScore: 93, lastUpdate: d(6), updateFrequency: 'WEEKLY',
        milestones: [
          { id: 'm9a', title: 'Dataset & Model v1 (Paddy + Cotton)', description: 'Collect 120,000 multispectral images from 40 farms; train ResNet50 model for paddy blast, brown spot, and cotton bollworm.', goal: 'F1-score ≥ 0.88 on test set', deliverable: 'Model weights + evaluation on unseen farms', timeWindow: '4 Months', status: 'COMPLETED', fundRelease: 18000, evidenceLink: 'https://arxiv.org/cropguard' },
          { id: 'm9b', title: 'Season 1 Field Deployment (30 Farms, Telangana)', description: 'Commercial deployment across 30 farms; validated savings in pesticide costs.', goal: '30% pesticide reduction; 15% yield improvement vs control', deliverable: 'Season 1 impact report + farmer testimonials', timeWindow: '5 Months', status: 'ACTIVE', fundRelease: 22000 },
          { id: 'm9c', title: 'Expand to Wheat (Haryana) + Subscription Model', description: 'Retrain model for wheat rust and Fusarium; launch ₹2,000/season subscription.', goal: '200 paying farms by end of season', deliverable: 'Subscription dashboard + Haryana pilot report', timeWindow: '3 Months', status: 'PENDING', fundRelease: 12000 }
        ],
        updates: [
          { id: 'upd11', timestamp: d(6), milestoneId: 'm9b', summary: 'Season 1 Week 6 — 18 of 30 farms surveyed; 2 early alerts triggered', done: '18 farms completed first flight survey. CropGuard detected early-stage paddy blast on 2 farms 19 days before visible symptoms — farmers applied targeted fungicide to 12% of field instead of blanket spray.', changed: 'Added WhatsApp alert system — heatmap PDFs now auto-sent to farmers after each flight.', blocked: 'Monsoon delays grounded drone operations for 5 days.', evidence: ['https://cropguard.in/season1/week6'] }
        ],
        qa: [
          { id: 'qa9', userId: 'usr-002', userName: 'Priya Sharma', question: 'How do you validate early detection claims against actual outcomes?', answer: 'We run a randomised control trial — half the participating farms get CropGuard alerts and the other half use conventional scouting. End-of-season yield and pesticide spend are independently measured and compared.', timestamp: d(22) }
        ],
        auditHistory: [
          { id: 'aud26', action: 'PROJECT_START', timestamp: d(100), userId: 'usr-005', details: 'CropGuard project launched.' },
          { id: 'aud27', action: 'MILESTONE_COMPLETE', timestamp: d(40), userId: 'usr-005', details: 'Dataset and Model v1 milestone completed. 89.3% F1 score achieved.' },
          { id: 'aud28', action: 'SKILL_APPROVED', timestamp: d(50), userId: 'usr-005', details: 'Nikhil Joshi approved as ML contributor.' }
        ],
        incentives: [
          { id: 'inc9', type: 'Product', title: 'Beta Farm Subscription', description: 'Free 1-season CropGuard subscription for contributing farms (₹4,000 value).', eligible: 'Both', deliveryTiming: 'After Milestone', unlockedAtMilestoneId: 'm9a', status: 'Unlocked' }
        ],
        hasIncentives: true
      },

      // ─── AGRICULTURE 2 ───────────────────────────────────────────────────────
      {
        id: 'proj-agri-002',
        creatorId: 'usr-005', creatorName: 'Suresh Reddy',
        title: 'FarmDirect — Village-to-Consumer Marketplace',
        oneLineSummary: 'Zero-middleman produce delivery from 500 farmers to urban consumers.',
        category: 'Agriculture', projectType: 'SOCIAL_IMPACT',
        problem: 'A tomato that leaves a farmer\'s field at ₹8/kg reaches the consumer at ₹40/kg — with the farmer receiving only 20% of final value. 4-5 layers of middlemen, cold-chain failure, and APMCs extract the rest.',
        solution: 'FarmDirect is a mobile marketplace where farmers list produce with photos + quantity + price. Urban consumers order for next-day delivery. Our fleet of 12 refrigerated mini-trucks handles last-mile logistics. Farmers receive 72-hour payment via UPI.',
        stack: 'React Native, Node.js, MongoDB, Google Maps Platform, Razorpay, Firebase Cloud Messaging',
        fundingGoal: 20000, fundingRaised: 20000,
        backerIds: ['usr-001', 'usr-002', 'usr-003', 'usr-006', 'usr-008', 'usr-010'],
        pendingAnchors: [],
        upiId: 'suresh.reddy@upi', upiDisplayName: 'FarmDirect',
        projectLinks: [
          { id: 'pl20', label: 'App — Google Play', url: 'https://play.google.com/farmdirect', type: 'link' },
          { id: 'pl21', label: 'Impact Report — Year 1', url: 'https://farmdirect.in/impact', type: 'link' }
        ],
        contactEmail: 'suresh.reddy@example.com', duration: '8 Months',
        financialBreakdown: [
          { id: 'fb38', item: 'App Development (React Native)', amount: 9000, description: 'Farmer + Consumer apps + Admin dashboard.', status: 'SPENT' },
          { id: 'fb39', item: 'Fleet Deposit (3 refrigerated bikes)', amount: 7000, description: '3-month deposit on 3 refrigerated last-mile bikes.', status: 'SPENT' },
          { id: 'fb40', item: 'Farmer Onboarding & Training', amount: 4000, description: 'Field staff for onboarding 500 farmers; smartphone literacy training.', status: 'SPENT' }
        ],
        skillsNeeded: ['Logistics Operations', 'Mobile Dev'],
        skillContributors: [
          { id: 'sc13', userId: 'usr-003', userName: 'Kavya Nair', skillCategory: 'Social Impact', specificSkill: 'Farmer Rights & Contract Legal Review', level: 'Advanced', contributionType: 'One-time', commitment: '10h total', duration: '2 Weeks', tasks: 'Reviewing farmer onboarding contracts to ensure fair terms; drafting a Farmer Rights Charter.', output: 'Farmer Rights Charter (published) + contract templates', status: 'COMPLETED', timestamp: d(110), completionNote: 'Excellent work. The charter became a model for other marketplaces.', isLearning: false, availability: 'Low', preferredCommunication: 'Email' }
        ],
        status: 'COMPLETED', reputationScore: 97, lastUpdate: d(25), updateFrequency: 'WEEKLY',
        milestones: [
          { id: 'm10a', title: 'MVP App + 50 Farmer Pilot', description: 'Ship MVP app; onboard 50 farmers in Sangareddy district for a 4-week trial.', goal: '50 farmers live; ₹2 lakh in transactions', deliverable: 'App + transaction records', timeWindow: '3 Months', status: 'COMPLETED', fundRelease: 8000, evidenceLink: 'https://farmdirect.in/pilot-report' },
          { id: 'm10b', title: 'Scale to 500 Farmers + Urban Delivery Live', description: 'Expand to 500 farmers; launch consumer deliveries in Hyderabad.', goal: '500 farmers onboarded; 200 daily orders', deliverable: 'Scale report + consumer app store listing', timeWindow: '3 Months', status: 'COMPLETED', fundRelease: 8000 },
          { id: 'm10c', title: 'Sustainability — Break-even Operations', description: 'Achieve operational break-even through delivery fees and platform commission.', goal: 'Monthly GMV ₹18 lakh with net positive margin', deliverable: 'Financial audit + Year 1 report', timeWindow: '2 Months', status: 'COMPLETED', fundRelease: 4000 }
        ],
        updates: [
          { id: 'upd12', timestamp: d(25), milestoneId: 'm10c', summary: 'FarmDirect — Year 1 Complete: ₹2.1 Cr GMV, 487 active farmers', done: 'Year 1 complete. ₹2.1 crore GMV processed. 487 active farmers. Average farmer income increase: 34%. Operationally break-even since Month 7.', changed: 'N/A — project complete.', blocked: 'None.', evidence: ['https://farmdirect.in/impact'] }
        ],
        qa: [],
        auditHistory: [
          { id: 'aud29', action: 'PROJECT_START', timestamp: d(230), userId: 'usr-005', details: 'FarmDirect project launched.' },
          { id: 'aud30', action: 'SKILL_COMPLETED', timestamp: d(110), userId: 'usr-005', details: 'Kavya Nair completed legal review contribution.' },
          { id: 'aud31', action: 'MILESTONE_COMPLETE', timestamp: d(150), userId: 'usr-005', details: 'MVP + 50-farmer pilot complete.' },
          { id: 'aud32', action: 'MILESTONE_COMPLETE', timestamp: d(80), userId: 'usr-005', details: '500-farmer scale milestone complete.' },
          { id: 'aud33', action: 'PROJECT_CLOSED', timestamp: d(25), userId: 'usr-005', details: 'FarmDirect completed — operational break-even achieved.' }
        ],
        incentives: [],
        hasIncentives: false
      },

      // ─── EDUCATION 1 ─────────────────────────────────────────────────────────
      {
        id: 'proj-edu-001',
        creatorId: 'usr-006', creatorName: 'Meera Iyer',
        title: 'BrailleLearn — Tactile STEM Education Kit',
        oneLineSummary: 'Hands-on physics, chemistry, and biology kits for visually impaired students.',
        category: 'Education', projectType: 'SOCIAL_IMPACT',
        problem: 'Visually impaired students in India have virtually no access to practical science education. Diagrams, graphs, and lab experiments are inaccessible without costly specialised equipment — causing 80% dropout from STEM subjects by Class 9.',
        solution: 'BrailleLearn is a set of tactile STEM experiment kits aligned to NCERT Classes 6-10. Each kit contains 3D-printed models, textured diagrams, Braille-labelled measurement tools, and audio-guided experiment manuals. Students perform real experiments — not simulations.',
        methodology: 'Co-design with blind students and special educators → NCERT curriculum mapping → prototype testing in 5 schools → revisions → mass production with SHG manufacturing partner → deployment with teacher training.',
        fundingGoal: 28000, fundingRaised: 28000,
        backerIds: ['usr-001', 'usr-002', 'usr-003', 'usr-004', 'usr-009'],
        pendingAnchors: [],
        upiId: 'meera.iyer@upi', upiDisplayName: 'BrailleLearn',
        projectLinks: [
          { id: 'pl22', label: 'Impact Report — 220 Schools', url: 'https://braillelearn.in/impact', type: 'link' },
          { id: 'pl23', label: 'Build Files (Open Source)', url: 'https://github.com/braillelearn/kits', type: 'link' }
        ],
        contactEmail: 'meera.iyer@example.com', duration: '12 Months',
        financialBreakdown: [
          { id: 'fb41', item: '3D Printing & Moulding (500 kits)', amount: 12000, description: 'Resin prints + injection-moulded tactile components.', status: 'SPENT' },
          { id: 'fb42', item: 'Braille Printing & Audio Production', amount: 6000, description: 'Braille manuals + QR-linked audio guides per experiment.', status: 'SPENT' },
          { id: 'fb43', item: 'Teacher Training Workshops', amount: 6000, description: '20 workshop sessions across 5 states.', status: 'SPENT' },
          { id: 'fb44', item: 'NIF Grant Administration', amount: 4000, description: 'Reporting and compliance for NIF co-funding.', status: 'SPENT' }
        ],
        skillsNeeded: ['Industrial Design', '3D Printing', 'Special Education'],
        skillContributors: [
          { id: 'sc14', userId: 'usr-004', userName: 'Aryan Kapoor', skillCategory: 'Arts', specificSkill: 'Tactile Diagram Design & 3D Modelling', level: 'Intermediate', contributionType: 'One-time', commitment: '35h total', duration: '6 Weeks', tasks: 'Designing the tactile diagram library — converting 80 NCERT diagrams to 3D-printable STL files with appropriate texture contrast.', output: '80 STL files (CC BY, published on GitHub)', status: 'COMPLETED', timestamp: d(200), completionNote: 'The STL library has since been downloaded 2,400 times by schools globally.', isLearning: true, availability: 'Low', preferredCommunication: 'Email' }
        ],
        status: 'COMPLETED', reputationScore: 99, lastUpdate: d(40), updateFrequency: 'MONTHLY',
        milestones: [
          { id: 'm11a', title: 'Prototype + School Trial (5 Schools)', description: 'Develop prototype kit; trial with 5 special-need schools; revise.', goal: '80% student comprehension on post-test; teacher satisfaction ≥4/5', deliverable: 'Trial report + revised prototype', timeWindow: '3 Months', status: 'COMPLETED', fundRelease: 8000, evidenceLink: 'https://braillelearn.in/trial-report' },
          { id: 'm11b', title: 'Mass Production — 500 Kits', description: '500 complete kits manufactured; teacher training workshops in 5 states.', goal: '500 kits delivered to 220 schools', deliverable: 'Delivery receipts + training records', timeWindow: '5 Months', status: 'COMPLETED', fundRelease: 14000 },
          { id: 'm11c', title: 'Open Source Release + Replication Guide', description: 'Publish all design files + curriculum + manufacturing guide under CC BY.', goal: '3 external organisations self-replicate', deliverable: 'GitHub release + documentation site', timeWindow: '4 Months', status: 'COMPLETED', fundRelease: 6000 }
        ],
        updates: [
          { id: 'upd13', timestamp: d(40), milestoneId: 'm11c', summary: 'Project Complete — 220 schools, 4,800 students, 2,400+ STL downloads', done: 'All milestones complete. 220 schools across Tamil Nadu, Karnataka, Andhra, Telangana, and Kerala. 4,800 students using kits. Open-source release downloaded 2,400 times globally.', changed: 'N/A.', blocked: 'None.', evidence: ['https://braillelearn.in/impact', 'https://github.com/braillelearn/kits'] }
        ],
        qa: [
          { id: 'qa10', userId: 'usr-001', userName: 'Rohan Mehta', question: 'Are the kit design files truly open-source for any school to print?', answer: 'Fully open — CC BY licence. All STLs, Braille source files, and experiment guides are on GitHub. Any school with a 3D printer can print the tactile components for under ₹800/kit in materials.', timestamp: d(50) }
        ],
        auditHistory: [
          { id: 'aud34', action: 'PROJECT_START', timestamp: d(300), userId: 'usr-006', details: 'BrailleLearn project launched.' },
          { id: 'aud35', action: 'SKILL_COMPLETED', timestamp: d(200), userId: 'usr-006', details: 'Aryan Kapoor completed tactile diagram library (80 STLs).' },
          { id: 'aud36', action: 'MILESTONE_COMPLETE', timestamp: d(220), userId: 'usr-006', details: 'Prototype + School Trial milestone complete.' },
          { id: 'aud37', action: 'MILESTONE_COMPLETE', timestamp: d(120), userId: 'usr-006', details: '500 kits delivered to 220 schools.' },
          { id: 'aud38', action: 'PROJECT_CLOSED', timestamp: d(40), userId: 'usr-006', details: 'BrailleLearn successfully completed and open-sourced.' }
        ],
        incentives: [
          { id: 'inc10', type: 'Product', title: 'Complimentary Kit', description: 'One complete BrailleLearn kit shipped to skill contributors.', eligible: 'Skill', deliveryTiming: 'After Project', status: 'Delivered' }
        ],
        hasIncentives: true
      },

      // ─── EDUCATION 2 ─────────────────────────────────────────────────────────
      {
        id: 'proj-edu-002',
        creatorId: 'usr-006', creatorName: 'Meera Iyer',
        title: 'CodeFirst — Programming Bootcamp for Rural High Schools',
        oneLineSummary: '6-month coding bootcamp for Class 10-12 students in rural schools with no CS teachers.',
        category: 'Education', projectType: 'SOCIAL_IMPACT',
        problem: '78% of Indian government schools have no qualified computer science teacher. Rural students who want to study programming have no structured pathway — and private coding bootcamps are completely out of reach at ₹60,000-1,50,000.',
        solution: 'CodeFirst delivers a 6-month curriculum (Python → Web basics → one capstone project) via weekly 2-hour Zoom sessions with volunteer mentors from the tech industry, supported by offline print workbooks and WhatsApp homework review. Cost per student: ₹1,200 (covered by project funds).',
        methodology: 'Partner schools identified → student cohort selected (merit + need) → mentor volunteer pool trained → weekly sessions + weekly homework → mid-point assessment → capstone project → graduation ceremony + placement support.',
        fundingGoal: 42000, fundingRaised: 19000,
        backerIds: ['usr-003', 'usr-007', 'usr-009'],
        pendingAnchors: [
          { id: 'pa5', userId: 'usr-001', userName: 'Rohan Mehta', amount: 5000, timestamp: d(1), status: 'PENDING' }
        ],
        upiId: 'meera.iyer@upi', upiDisplayName: 'CodeFirst Bootcamp',
        projectLinks: [
          { id: 'pl24', label: 'Curriculum (Open Access)', url: 'https://codefirst.in/curriculum', type: 'link' },
          { id: 'pl25', label: 'Cohort 1 Projects Gallery', url: 'https://codefirst.in/projects/cohort-1', type: 'link' }
        ],
        contactEmail: 'meera.iyer@example.com', duration: '18 Months',
        financialBreakdown: [
          { id: 'fb45', item: 'Curriculum Development', amount: 8000, description: 'Writing and design of 24-week Python + Web curriculum; print workbooks (PDF + offset).', status: 'ALLOCATED' },
          { id: 'fb46', item: 'Student Stipend (Internet + Device)', amount: 16000, description: '₹400/month data stipend for 80 students × 5 months.', status: 'ESTIMATED' },
          { id: 'fb47', item: 'Mentor Coordination & Platform', amount: 6000, description: 'LMS setup, Zoom Pro licences, mentor training.', status: 'ALLOCATED' },
          { id: 'fb48', item: 'Capstone Project Prizes', amount: 4000, description: 'Laptops and cash prizes for top 5 capstone projects.', status: 'ESTIMATED' },
          { id: 'fb49', item: 'Graduation + Placement Support', amount: 8000, description: 'Graduation events in partner schools + placement connections.', status: 'ESTIMATED' }
        ],
        skillsNeeded: ['Python Mentoring', 'Web Dev Teaching', 'Curriculum Writing', 'Volunteer Coordination'],
        skillContributors: [
          { id: 'sc15', userId: 'usr-007', userName: 'Nikhil Joshi', skillCategory: 'Technology', specificSkill: 'Python + ML Curriculum Design', level: 'Advanced', contributionType: 'Ongoing', commitment: '4h/week', duration: '6 Months', tasks: 'Writing the advanced Python module and an introductory ML capstone track; mentoring 2 student groups weekly.', output: 'Complete Python + ML module (CC BY on GitHub)', status: 'APPROVED', timestamp: d(15), isLearning: false, availability: 'Medium', preferredCommunication: 'Zoom' }
        ],
        status: 'ACTIVE', reputationScore: 94, lastUpdate: d(8), updateFrequency: 'WEEKLY',
        milestones: [
          { id: 'm12a', title: 'Curriculum + Cohort 1 Launch (40 Students)', description: 'Complete 24-week curriculum; launch Cohort 1 with 40 students from 4 rural high schools in Tamil Nadu.', goal: '40 students enrolled; Week 1 session complete', deliverable: 'Curriculum PDF + session recordings', timeWindow: '3 Months', status: 'ACTIVE', fundRelease: 14000 },
          { id: 'm12b', title: 'Cohort 1 Graduation + Placement', description: 'All 40 students complete the 6-month programme; capstone projects showcased; top students placed in internships.', goal: '80% completion rate; 5 students placed', deliverable: 'Graduation report + capstone gallery', timeWindow: '7 Months', status: 'PENDING', fundRelease: 18000 },
          { id: 'm12c', title: 'Cohort 2 (80 Students) + Open Curriculum Release', description: 'Double cohort size; publish full curriculum open-source; onboard 10 more mentor volunteers.', goal: '80 students; curriculum on GitHub', deliverable: 'Cohort 2 launch + GitHub release', timeWindow: '8 Months', status: 'PENDING', fundRelease: 10000 }
        ],
        updates: [
          { id: 'upd14', timestamp: d(8), milestoneId: 'm12a', summary: 'Curriculum 80% complete; 42 students enrolled', done: 'Weeks 1-20 of curriculum written and reviewed. 42 students enrolled from 4 schools in Tirunelveli, Madurai, Thanjavur, and Namakkal districts.', changed: 'Added a physical workbook component (offline-first) after learning that 12 students have unreliable internet.', blocked: 'Waiting for 3 mentor volunteers to complete onboarding. Actively recruiting.', evidence: ['https://codefirst.in/curriculum'] }
        ],
        qa: [
          { id: 'qa11', userId: 'usr-009', userName: 'Vikram Pillai', question: 'Can industry professionals volunteer as mentors?', answer: 'Absolutely — we\'d love more mentors. Commitment is just 2 hours per week for 6 months. Fill in the mentor form at codefirst.in/mentor and we\'ll get you onboarded within a week.', timestamp: d(12) }
        ],
        auditHistory: [
          { id: 'aud39', action: 'PROJECT_START', timestamp: d(45), userId: 'usr-006', details: 'CodeFirst Bootcamp project launched.' },
          { id: 'aud40', action: 'SKILL_APPROVED', timestamp: d(15), userId: 'usr-006', details: 'Nikhil Joshi approved as Python + ML Curriculum contributor.' }
        ],
        incentives: [
          { id: 'inc11', type: 'Credit', title: 'Founding Mentor Recognition', description: 'Featured in all CodeFirst publications and graduation ceremonies as a founding mentor.', eligible: 'Skill', deliveryTiming: 'After Milestone', unlockedAtMilestoneId: 'm12a', status: 'Upcoming' }
        ],
        hasIncentives: true
      }
    ];

    await db.collection('projects').insertMany(dummyProjects);
    res.json({ success: true, users: 10, projects: 12, note: 'All passwords: password123' });
  } catch (error) {
    console.error('Seed error:', error);
    res.status(500).json({ error: 'Seed failed' });
  }
});

const root = process.cwd();

app.use(express.static(path.join(root, "dist")));

app.get(/.*/, (req, res) => {
  res.sendFile(path.join(root, "dist", "index.html"));
});
