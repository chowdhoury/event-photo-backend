FROM node:20-alpine

WORKDIR /app

COPY package*.json ./

RUN npm install --production

COPY . .

# Create local storage directory
RUN mkdir -p storage/uploads

EXPOSE 5000

# Run migrations and start server
CMD ["sh", "-c", "npm run db:migrate && npm start"]
