// Loads every tool module once. A new module adds its file here.
require('./generalTools');
require('./itTools');
require('./itActionTools');
require('./systemTools');

module.exports = require('./registry');
