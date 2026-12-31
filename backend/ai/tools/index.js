// Loads every tool module once. A new module adds its file here.
require('./generalTools');
require('./itTools');

module.exports = require('./registry');
