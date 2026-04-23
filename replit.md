# CrowdFundX Registry

## Overview
CrowdFundX is an institutional growth registry — a trust-oriented crowdfunding platform where process is the asset. Users can track milestones, verify skills, and build a lasting reputation. Projects span Technology, Sustainability, Social Impact, Arts, Agriculture, and Education.

## Project Architecture
- **Frontend**: React 19 + TypeScript, Vite build tool
- **Backend**: Express.js + MongoDB Atlas (cloud-hosted)
- **Styling**: Tailwind CSS v3 (PostCSS, no CDN), custom colors: cobalt/ink/accent/surface
- **Icons**: Lucide React
- **Auth**: JWT (7-day tokens) + bcrypt password hashing (cost 12)
- **Avatars**: DiceBear Avataaars API seeded with user email — consistent across signup and profile views
- **Structure**:
  - `/pages` — LandingPage, CreateProject, ProjectDetails, UserProfile, AdminHub, AuthFlow
  - `/components` — Reusable UI components
  - `/services` — dbService (API calls), mongodb (Atlas connection)
  - `/types.ts` — TypeScript type definitions (User, Project, Milestone, SkillContribution, etc.)
  - `/server.ts` — Express API + `/api/seed` + `/api/user/by-id/:id`

## Development
- Run `npm run dev` to start both frontend (port 5000) and backend (port 3001) concurrently
- Requires Node.js 20+
- Seed the database: `POST /api/seed` (resets + inserts 10 users + 12 projects)

## Test Credentials (all passwords: `password123`)

| Name | Email | Role | Focus |
|------|-------|------|-------|
| Rohan Mehta | rohan.mehta@example.com | Creator | Technology |
| Priya Sharma | priya.sharma@example.com | Creator | Sustainability |
| Kavya Nair | kavya.nair@example.com | Creator | Social Impact |
| Aryan Kapoor | aryan.kapoor@example.com | Creator | Arts |
| Suresh Reddy | suresh.reddy@example.com | Creator | Agriculture |
| Meera Iyer | meera.iyer@example.com | Creator + Skill | Education |
| Nikhil Joshi | nikhil.joshi@example.com | Skill Contributor | ML/AI across projects |
| Shreya Das | shreya.das@example.com | Creator | Sustainability |
| Vikram Pillai | vikram.pillai@example.com | Creator + Skill | Technology |
| Ananya Singh | ananya.singh@example.com | Creator + Skill | Arts/Design |

## Configuration
- Port: 5000 (frontend, Vite dev server)
- Port: 3001 (backend, Express API)
- Host: 0.0.0.0 (allows external access)
- Vite proxies `/api` requests to the backend on port 3001
- Vite is configured to allow all hosts for Replit proxy compatibility
- Required secret: MONGODB_URI (MongoDB Atlas connection string)

## Authentication
- Users sign up with email/password stored in MongoDB
- Passwords are hashed with bcrypt (cost factor 12) before storage
- Sign in validates credentials using bcrypt.compare

## Database Collections
- `users` - User profiles with authentication
- `projects` - Project data with all details

## API Endpoints
- POST `/api/auth/signup` - Register new user
- POST `/api/auth/signin` - Authenticate user
- GET `/api/user/:email` - Get user by email
- POST `/api/user` - Update user
- GET `/api/projects` - Get all projects
- POST `/api/projects` - Save/replace all projects
- PATCH `/api/projects/:id` - Update single project
- DELETE `/api/projects/:id` - Delete project
- POST `/api/seed` - Seed database with dummy data
- GET `/api/health` - Health check

## Categories
Technology, Sustainability, Social Impact, Arts, Agriculture, Education

## Dummy Accounts (for testing)
All use password: password123
- maya.chen@example.com (Technology)
- alex.rivera@example.com (Sustainability)
- priya.sharma@example.com (Social Impact)
- jordan.blake@example.com (Arts)
- samuel.okonkwo@example.com (Agriculture)
- emma.watson@example.com (Education)

## User Preferences
(No preferences recorded yet)

## Recent Changes
- February 2026: Real-World & Database Constraints
  - Implemented database-level unique indexes for emails and IDs.
  - Added backend ownership verification for project updates.
  - Restricted profile updates to authenticated owners only.
  - Added input validation (min password length, required fields) on signup.
  - Enhanced server logging for production debugging.
- January 2026: Notification & Approval System
  - Skill contributor and capital contribution requests now send notifications to project creators
  - Project creators can approve/deny requests directly from the notification dropdown
  - Approved capital contributions are added to project funding
  - Approved skill contributors are added to the project skill contributors list
  - Both applicant and creator receive notifications about approval/denial decisions
  - All actions are logged in the project audit history
- January 2026: MongoDB Integration & Authentication
  - Connected app to MongoDB Atlas for persistent storage
  - Implemented proper login/signup with database validation
  - Added seed endpoint to create dummy users and projects (1 per category)
  - Removed localStorage fallback for projects
  - Created 6 dummy user profiles with projects
- January 2026: Initial setup for Replit environment
  - Configured Vite for port 5000 with allowedHosts
  - Installed local React/Lucide dependencies
  - Removed ESM CDN import maps in favor of local packages
