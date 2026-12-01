'use strict';

const express = require('express');
const asyncHandler = require('../utils/async-handler');
const { sendSuccess } = require('../utils/api-response');
const AppError = require('../utils/app-error');
const HTTP_STATUS = require('../constants/http-status');
const ERROR_CODES = require('../constants/error-codes');
const { rtuFarm } = require('../simulator/rtu-farm');

const router = express.Router();
const guarded = operation => asyncHandler(async (req, res) => {
  let data;
  try { data = await operation(req); }
  catch (error) {
    throw new AppError(error.message, {
      statusCode: HTTP_STATUS.UNPROCESSABLE_ENTITY,
      code: ERROR_CODES.VALIDATION_ERROR,
    });
  }
  return sendSuccess(res, { data });
});
router.get('/', guarded(() => rtuFarm.getStatus()));
router.get('/ports', guarded(() => rtuFarm.listPorts()));
router.get('/devices/:key/values', guarded(req => rtuFarm.values(req.params.key)));
router.put('/configuration', guarded(req => rtuFarm.importConfiguration(req.body?.devices)));
router.put('/devices/:key', guarded(req => rtuFarm.configure(req.params.key, req.body || {})));
router.post('/devices/:key/start', guarded(req => rtuFarm.start(req.params.key)));
router.post('/devices/:key/stop', guarded(req => rtuFarm.stop(req.params.key)));

module.exports = router;
