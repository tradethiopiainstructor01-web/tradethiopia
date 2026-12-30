const { File } = require('node-fetch-native-with-agent');
const Project = require('../models/Project');
const { storage } = require('../config/appwriteClient');

const normalizeRole = (role = '') => role.toString().trim().toLowerCase().replace(/[^a-z0-9]/g, '');
const isItManagerRole = (role) => ['admin', 'itmanager', 'itadmin'].includes(normalizeRole(role));
const displayName = (user = {}) => user.fullName || user.name || user.username || user.email || '';
const DOC_CATEGORIES = ['plan', 'requirements', 'design', 'technical', 'contract', 'report', 'other'];

const fileUrl = (fileId) =>
  `https://cloud.appwrite.io/v1/storage/buckets/${process.env.APPWRITE_BUCKET_ID}/files/${fileId}/view?project=${process.env.APPWRITE_PROJECT_ID}`;

const present = (project) => {
  const item = project.toObject ? project.toObject() : project;
  return {
    documents: (item.documents || []).map((doc) => ({ ...doc, url: fileUrl(doc.fileId) })),
    links: item.links || [],
  };
};

const loadProject = async (req, res) => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Login required' });
    return null;
  }
  const project = await Project.findById(req.params.id);
  if (!project) {
    res.status(404).json({ success: false, message: 'Project not found' });
    return null;
  }
  return project;
};

// GET /api/it-projects/:id/documents
const listDocuments = async (req, res) => {
  try {
    const project = await loadProject(req, res);
    if (!project) return;
    res.json({ success: true, data: present(project) });
  } catch (error) {
    console.error('listDocuments error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// POST /api/it-projects/:id/documents (multipart: file, category)
const uploadDocument = async (req, res) => {
  try {
    const project = await loadProject(req, res);
    if (!project) return;
    if (!req.file) return res.status(400).json({ success: false, message: 'Choose a file to upload.' });

    const appwriteFile = await storage.createFile({
      bucketId: process.env.APPWRITE_BUCKET_ID,
      fileId: 'unique()',
      file: new File([req.file.buffer], `${Date.now()}-${req.file.originalname}`, { type: req.file.mimetype }),
    });
    const category = DOC_CATEGORIES.includes(req.body?.category) ? req.body.category : 'other';
    project.documents.push({
      fileId: appwriteFile.$id,
      name: req.file.originalname,
      mimeType: req.file.mimetype,
      size: req.file.size,
      category,
      uploadedBy: req.user._id,
      uploadedByName: displayName(req.user),
    });
    await project.save();
    res.status(201).json({ success: true, data: present(project) });
  } catch (error) {
    console.error('uploadDocument error', error);
    res.status(500).json({ success: false, message: error.message || 'Upload failed' });
  }
};

// DELETE /api/it-projects/:id/documents/:docId (uploader or IT manager)
const deleteDocument = async (req, res) => {
  try {
    const project = await loadProject(req, res);
    if (!project) return;
    const doc = project.documents.id(req.params.docId);
    if (!doc) return res.status(404).json({ success: false, message: 'Document not found' });
    const isUploader = doc.uploadedBy && String(doc.uploadedBy) === String(req.user._id);
    if (!isUploader && !isItManagerRole(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Only the uploader or an IT Manager can remove this document.' });
    }
    const { fileId } = doc;
    doc.deleteOne();
    await project.save();
    try {
      await storage.deleteFile({ bucketId: process.env.APPWRITE_BUCKET_ID, fileId });
    } catch (err) {
      console.warn('Appwrite delete failed (record removed anyway):', err.message);
    }
    res.json({ success: true, data: present(project) });
  } catch (error) {
    console.error('deleteDocument error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// POST /api/it-projects/:id/links { title, url }
const addLink = async (req, res) => {
  try {
    const project = await loadProject(req, res);
    if (!project) return;
    const title = String(req.body?.title || '').trim();
    let url = String(req.body?.url || '').trim();
    if (!title || !url) return res.status(400).json({ success: false, message: 'Title and URL are required.' });
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    try {
      // eslint-disable-next-line no-new
      new URL(url);
    } catch {
      return res.status(400).json({ success: false, message: 'Enter a valid URL.' });
    }
    project.links.push({ title: title.slice(0, 120), url, addedByName: displayName(req.user) });
    await project.save();
    res.status(201).json({ success: true, data: present(project) });
  } catch (error) {
    console.error('addProjectLink error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// DELETE /api/it-projects/:id/links/:linkId (IT manager)
const removeLink = async (req, res) => {
  try {
    const project = await loadProject(req, res);
    if (!project) return;
    if (!isItManagerRole(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Only an IT Manager can remove links.' });
    }
    const link = project.links.id(req.params.linkId);
    if (!link) return res.status(404).json({ success: false, message: 'Link not found' });
    link.deleteOne();
    await project.save();
    res.json({ success: true, data: present(project) });
  } catch (error) {
    console.error('removeProjectLink error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = { listDocuments, uploadDocument, deleteDocument, addLink, removeLink };
