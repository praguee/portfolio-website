# Portfolio Website Improvements

## Overview
Comprehensive list of improvements to fix accessibility, SEO, UX, and code quality issues identified in the portfolio website.

## Decision Points - Needs Your Input

### 1. Projects Section
**Current Issue:** Projects 2 and 3 appear to be the same project (same GitHub repo, different Google Drive folders)

**Options:**
- [ ] Keep as separate projects with different descriptions
- [ ] Merge into one project entry
- [ ] These are actually different projects (clarify what each demonstrates)

**Action Item:** Decide which approach and provide details if merging

---

### 2. Live Demo Links
**Current Issue:** "Live Demo" buttons link to Google Drive folders, not actual live deployments

**Options:**
- [ ] Replace with actual live deployment URLs (provide URLs)
- [ ] Remove "Live Demo" button and keep only GitHub link
- [ ] Keep Google Drive links but rename to "Documentation" or "Artifacts"

**Action Item:** Clarify what should link to for each project

---

### 3. Resume/CV File
**Current Issue:** Button links to `resume-example.pdf` (placeholder)

**Options:**
- [ ] Replace with actual resume PDF filename (provide filename)
- [ ] Keep as placeholder for now (we'll update later)
- [ ] Remove resume download feature

**Action Item:** Provide actual resume filename or decide to keep placeholder

---

### 4. Experience Section Organization
**Current Issue:** Two sections both titled "DevOps Engineering" with different skills

**Options:**
- [ ] Rename second section to "Cloud & Infrastructure"
- [ ] Rename second section to "Platform Management"
- [ ] Rename second section to "Other Tools & Technologies"
- [ ] Provide a different name

**Action Item:** Choose new name for second section (or let me suggest one)

---

### 5. About Section Bio
**Current Issue:** Current bio is basic; contains grammar error ("years of experience years of experience")

**Options:**
- [ ] Expand with specific achievements/metrics (provide details)
- [ ] Keep concise, just fix the grammar error
- [ ] Provide a new bio text

**Action Item:** Decide on bio approach and provide any additional content

---

### 6. Contact Form Implementation
**Current Issue:** Contact section only displays info, no way to send messages

**Options:**
- [ ] Use Formspree (easiest, free tier available)
- [ ] Use Netlify Forms (if deploying to Netlify)
- [ ] Add email backend (if you have a server)
- [ ] Keep contact info only (no form needed)

**Action Item:** Choose preferred contact method

---

### 7. Favicon
**Current Issue:** No favicon defined

**Options:**
- [ ] Add a simple generic favicon (I can create)
- [ ] Use your initials "PK" as favicon
- [ ] Provide a custom image file
- [ ] Skip for now

**Action Item:** Choose favicon approach

---

### 8. SEO Meta Description
**Current Issue:** Missing meta description tag

**Suggested:** "Parag Khalde - DevOps Engineer specializing in Kubernetes, OpenShift, and Cloud Infrastructure"

**Action Item:** Approve or provide alternative text

---

### 9. Image Optimization
**Current Issue:** No lazy loading; could optimize performance

**Options:**
- [ ] Add lazy loading for below-fold images
- [ ] Optimize images with WebP format (if you have them)
- [ ] Skip for now (keep current approach)

**Action Item:** Decide on image optimization level

---

### 10. Icon Implementation
**Current Issue:** Repetitive `src-light` and `src-dark` attributes on every icon

**Options:**
- [ ] Refactor to CSS-based approach with data attributes
- [ ] Use CSS filters to invert light/dark versions
- [ ] Keep current approach as-is

**Action Item:** Choose refactoring approach preference

---

## Fixed Issues (Will Implement Once Decisions Made)

These will be done automatically:
- [ ] Fix accessibility: Convert image buttons to proper `<button>` or `<a>` elements
- [ ] Add ARIA labels where missing
- [ ] Mobile menu: Add click-outside-to-close functionality
- [ ] Fix grammar error in About section
- [ ] Add JSON-LD structured data for SEO
- [ ] Add Open Graph meta tags for social sharing
- [ ] Consolidate inline onclick handlers with event delegation
- [ ] Improve CSS variable naming conventions
- [ ] Refactor theme toggle JavaScript for better maintainability

---

## Timeline
1. **Now:** Create branch and document this plan
2. **Later:** You review and provide decisions
3. **Next Session:** Implement all fixes based on your decisions

## Branch Name
`feature/portfolio-improvements`
