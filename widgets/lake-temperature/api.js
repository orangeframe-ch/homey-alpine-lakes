'use strict';

module.exports = {
  async getOverview({ homey }) {
    return homey.app.getWidgetOverview();
  },
  async getLayer({ homey, query }) {
    return homey.app.getWidgetLayer({
      slug: query && query.slug,
      model: query && query.model,
    });
  },
};
