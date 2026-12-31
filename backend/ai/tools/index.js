// Loads every tool module once. A new module adds its file here.
require('./generalTools');
require('./itTools');
require('./itActionTools');

module.exports = require('./registry');
