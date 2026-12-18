FROM golang:1.24-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /cheng-race .

FROM alpine:3.22
RUN apk add --no-cache ca-certificates
COPY --from=build /cheng-race /usr/local/bin/cheng-race
ENV RACE_LISTEN_ADDR=0.0.0.0:8080
EXPOSE 8080
USER 65532:65532
ENTRYPOINT ["/usr/local/bin/cheng-race"]
