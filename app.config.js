module.exports = ({ config }) => {
  if (process.env.CECUREUS_RENDER_DEMO !== 'true') {
    return config;
  }

  return {
    ...config,
    web: {
      ...config.web,
      output: 'single',
    },
  };
};
