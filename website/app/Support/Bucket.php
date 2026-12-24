<?php

namespace App\Support;

use GuzzleHttp\Psr7\Utils;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Psr\Http\Message\StreamInterface;
use RuntimeException;

/** The storage backups go to: the few requests of the S3 protocol they need (Cloudflare R2, Backblaze B2). */
class Bucket
{
    private string $region;

    public function __construct(private string $endpoint, private string $bucket, private string $key, private string $secret)
    {
        // R2 has one region; B2 wants its own, which is in its address.
        $this->region = preg_match('~^https://s3\.([a-z0-9-]+)\.backblazeb2\.com$~', $endpoint, $m) ? $m[1] : 'auto';
    }

    public function put(string $name, string $file): void
    {
        $this->send('PUT', $name, [], hash_file('sha256', $file), Utils::streamFor(Utils::tryFopen($file, 'r')));
    }

    public function delete(string $name): void
    {
        $this->send('DELETE', $name);
    }

    /** @return list<string> every name that begins with this */
    public function names(string $prefix): array
    {
        $names = [];
        $next = [];
        do {
            $xml = simplexml_load_string($this->send('GET', '', ['list-type' => '2', 'prefix' => $prefix] + $next)->body());
            if (! $xml || $xml->getName() !== 'ListBucketResult') {
                throw new RuntimeException('storage-এর তালিকা পড়া যায়নি');
            }
            foreach ($xml->Contents as $one) {
                $names[] = (string) $one->Key;
            }
            $more = (string) $xml->IsTruncated === 'true';
            $next = ['continuation-token' => (string) $xml->NextContinuationToken];
        } while ($more && $next['continuation-token'] !== '');

        return $names;
    }

    private function send(string $method, string $name, array $query = [], ?string $hash = null, ?StreamInterface $body = null): Response
    {
        $hash ??= hash('sha256', '');
        ksort($query);
        $ask = http_build_query($query, '', '&', PHP_QUERY_RFC3986);
        $path = '/'.implode('/', array_map(rawurlencode(...), explode('/', rtrim("$this->bucket/$name", '/'))));
        $port = parse_url($this->endpoint, PHP_URL_PORT);
        $host = parse_url($this->endpoint, PHP_URL_HOST).($port ? ":$port" : '');
        $time = gmdate('Ymd\THis\Z');
        $scope = substr($time, 0, 8)."/$this->region/s3/aws4_request";

        // AWS Signature Version 4.
        $signed = 'host;x-amz-content-sha256;x-amz-date';
        $request = "$method\n$path\n$ask\nhost:$host\nx-amz-content-sha256:$hash\nx-amz-date:$time\n\n$signed\n$hash";
        $key = "AWS4$this->secret";
        foreach (explode('/', $scope) as $part) {
            $key = hash_hmac('sha256', $part, $key, true);
        }
        $signature = hash_hmac('sha256', "AWS4-HMAC-SHA256\n$time\n$scope\n".hash('sha256', $request), $key);

        $http = Http::connectTimeout(20)->timeout(600)->withHeaders([
            'x-amz-date' => $time,
            'x-amz-content-sha256' => $hash,
            'Authorization' => "AWS4-HMAC-SHA256 Credential=$this->key/$scope, SignedHeaders=$signed, Signature=$signature",
        ]);
        if ($body) {
            $http->withBody($body, 'application/octet-stream');
        }
        $answer = $http->send($method, $this->endpoint.$path.($ask === '' ? '' : "?$ask"));
        if (! $answer->successful()) {
            // The code only: the answer's own words name the key.
            preg_match('~<Code>(\w+)</Code>~', $answer->body(), $code);
            throw new RuntimeException("backup-এর storage নেয়নি ({$answer->status()}".(isset($code[1]) ? " $code[1]" : '').')');
        }

        return $answer;
    }
}
