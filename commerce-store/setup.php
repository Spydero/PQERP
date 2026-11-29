<?php
define('WP_USE_THEMES', false);
$_SERVER['HTTP_HOST'] = 'localhost:8187';
$_SERVER['SCRIPT_NAME'] = '/index.php';
$_SERVER['PHP_SELF'] = '/index.php';
$_SERVER['REQUEST_URI'] = '/';
$_SERVER['SERVER_PROTOCOL'] = 'HTTP/1.1';
define('WP_INSTALLING', !file_exists('/var/www/html/.store-installed'));
require '/var/www/html/wp-load.php';
require_once ABSPATH . 'wp-admin/includes/upgrade.php';
require_once ABSPATH . 'wp-admin/includes/plugin.php';
if (!is_blog_installed()) {
    wp_install('Fieldstone Supply', 'merchant', 'merchant@example.test', false, '', getenv('STORE_ADMIN_PASSWORD'));
}
update_option('siteurl','http://localhost:8187');
update_option('home','http://localhost:8187');
touch('/var/www/html/.store-installed');
if (!is_plugin_active('woocommerce/woocommerce.php')) {
    $result = activate_plugin('woocommerce/woocommerce.php');
    if (is_wp_error($result)) throw new Exception($result->get_error_message());
    // Start a new WordPress request with WooCommerce fully bootstrapped.
    exit(0);
}
if (WC_VERSION !== '10.5.3') throw new Exception('Unexpected WooCommerce version');
wp_set_current_user(get_user_by('login','merchant')->ID);
$command = getenv('STORE_COMMAND');
if ($command === 'install') exit(0);
if ($command === 'seed') {
    WC_Install::create_tables();
    WC_Install::create_pages();
    foreach ([
        'woocommerce_currency'=>'INR','woocommerce_default_country'=>'IN:KA',
        'woocommerce_allowed_countries'=>'all','woocommerce_calc_taxes'=>'no',
        'woocommerce_enable_myaccount_registration'=>'yes','woocommerce_registration_generate_password'=>'no',
        'woocommerce_registration_generate_username'=>'yes','woocommerce_enable_guest_checkout'=>'no',
        'woocommerce_enable_checkout_login_reminder'=>'yes','woocommerce_coming_soon'=>'no',
        'woocommerce_cod_settings'=>['enabled'=>'yes','title'=>'Cash on delivery','enable_for_virtual'=>'yes'],
        'woocommerce_store_address'=>'1 Market Street','woocommerce_store_city'=>'Bengaluru','woocommerce_store_postcode'=>'560001'
    ] as $k=>$v) update_option($k,$v);
    foreach (['cart','checkout','myaccount'] as $page) {
        $tag = $page==='myaccount' ? 'my_account' : $page;
        wp_update_post(['ID'=>wc_get_page_id($page),'post_content'=>'[woocommerce_'.$tag.']']);
    }
    $zone = new WC_Shipping_Zone(0);
    if (!$zone->get_shipping_methods()) $zone->add_shipping_method('free_shipping');
    foreach ([['MUG','Stoneware mug','175'],['NOTE','Pocket notebook','90'],['BAG','Canvas tote','250']] as [$sku,$name,$price]) {
        $id=wc_get_product_id_by_sku($sku);
        $product=$id ? wc_get_product($id) : new WC_Product_Simple();
        $product->set_name($name); $product->set_sku($sku); $product->set_regular_price($price);
        $product->set_status('publish'); $product->save();
    }
    global $wp_rewrite;
    $wp_rewrite->set_permalink_structure('/%postname%/');
    flush_rewrite_rules(true);
    echo "Catalogue seeded. WooCommerce ".WC_VERSION."\n";
} elseif ($command === 'export') {
    $id=absint(getenv('STORE_ORDER_ID'));
    $request=new WP_REST_Request('GET','/wc/v3/orders/'.$id);
    $response=rest_do_request($request);
    if ($response->is_error()) throw new Exception('Order unavailable');
    echo wp_json_encode($response->get_data());
} elseif ($command === 'permalinks') {
    flush_rewrite_rules(true);
} elseif ($command === 'orders') {
    $page=1;
    do {
        $batch=wc_get_orders(['limit'=>50,'page'=>$page++,'paginate'=>true,'orderby'=>'ID','order'=>'ASC']);
        foreach ($batch->orders as $order) echo $order->get_id()."\t".$order->get_date_created()->date('c')."\t".$order->get_total()."\twoo-".$order->get_customer_id()."\n";
    } while ($page <= $batch->max_num_pages);
} else {
    $id=get_option('fieldstone_webhook');
    $hook = $id ? new WC_Webhook($id) : new WC_Webhook();
    if ($command === 'hook' || $command === 'unhook') {
        $hook->set_name('Fieldstone order intake'); $hook->set_topic('order.created');
        $hook->set_api_version('wp_api_v3'); $hook->set_user_id(get_current_user_id());
        $hook->set_delivery_url('http://adapter:8090/woocommerce');
        $hook->set_secret(getenv('WOO_WEBHOOK_SECRET'));
        $hook->set_status($command==='hook'?'active':'paused');
        $hook->save(); update_option('fieldstone_webhook',$hook->get_id());
        echo "Webhook ".$hook->get_status()."\n";
    } elseif ($command === 'replay') {
        $order=wc_get_order(absint(getenv('STORE_ORDER_ID')));
        if (!$order || !$id) throw new Exception('Choose an existing order and configure its webhook');
        $hook->deliver($order->get_id());
        echo "Delivery attempted. Inspect adapter status for receipt.\n";
    }
}
