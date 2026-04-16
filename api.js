'use strict';

module.exports = {
  async getStatus({ homey }) {
    return homey.app.getStatus();
  },
  async getLakes({ homey }) {
    return homey.app.getCatalog();
  },
  async getNearbyLakes({ homey }) {
    return homey.app.getNearbyLakes();
  },
  async getLocation({ homey }) {
    return homey.app.getLocation();
  },
  async postForceUpdate({ homey }) {
    return homey.app.forceUpdate();
  },
  async getPrimary({ homey }) {
    return homey.app.getPrimary();
  },
  async postPrimary({ homey, body }) {
    return homey.app.setPrimary(body || {});
  },
  async postDeviceShore({ homey, body }) {
    return homey.app.setDeviceShore(body || {});
  },
};
