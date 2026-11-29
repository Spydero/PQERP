<?php
// Allow this store's single internal Compose webhook receiver.
add_filter('http_request_host_is_external', function ($external, $host, $url) {
    return $url === 'http://adapter:8090/woocommerce' ? true : $external;
}, 10, 3);
add_filter('http_allowed_safe_ports', function ($ports, $host) {
    if ($host === 'adapter') $ports[] = 8090;
    return $ports;
}, 10, 2);
// Native Woo delivery runs at shutdown. The receiver commits locally before forwarding.
add_filter('woocommerce_webhook_deliver_async', '__return_false');
