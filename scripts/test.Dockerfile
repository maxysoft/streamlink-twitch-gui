FROM node:26.12.1-bookworm@sha256:3b764117159bda01d2396391e7789b6a9106af9729cfd001ef55e98557868310

# The base image lists its dated snapshot.debian.org archive as a comment next to each URIs line.
RUN sed -i -e '/^URIs: /d' -e 's|^# \(http://snapshot\.debian\.org/.*\)|URIs: \1|' \
		/etc/apt/sources.list.d/debian.sources \
	&& apt-get -o Acquire::Check-Valid-Until=false update \
	&& apt-get install -y --no-install-recommends \
		xvfb xauth \
		libnss3 libgtk-3-0 libgbm1 libasound2 libxss1 libxtst6 libatk-bridge2.0-0 libdrm2 \
		libxkbcommon0 libxcomposite1 libxdamage1 libxrandr2 libcups2 \
	&& rm -rf /var/lib/apt/lists/* \
	&& npm install -g yarn@1.22.22 \
	&& yarn --version
