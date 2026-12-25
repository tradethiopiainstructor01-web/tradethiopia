// ID and payment photos are stored inside the sales record and are about 90% of the collection.
// Leave them out of every list and calculation; only opening one record needs them.
const WITHOUT_PHOTOS = '-paymentScreenshot -nationalIdFrontImage -nationalIdBackImage -passportPhoto';

module.exports = { WITHOUT_PHOTOS };
