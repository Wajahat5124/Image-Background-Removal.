<?php
/**
 * Plugin Name: IBR — Image Background Removal Tool
 * Description: In-browser AI background remover for ImageBackgroundRemoval.site. Shortcode: [ibr_home]. Images are processed on the visitor's device and are never uploaded.
 * Version: 1.3.3
 * Author: ImageBackgroundRemoval.site
 */
if (!defined('ABSPATH')) exit;
define('IBR_URL', plugin_dir_url(__FILE__));

add_action('wp_enqueue_scripts', function () {
    global $post;
    if (is_a($post, 'WP_Post') && has_shortcode($post->post_content, 'ibr_home')) {
        wp_enqueue_style('ibr-tool', IBR_URL . 'assets/ibr.css', [], '1.3.3');
        if (function_exists('wp_enqueue_script_module')) {
            wp_enqueue_script_module('ibr-tool', IBR_URL . 'assets/ibr-133.js', [], '1.3.3');
        } else {
            wp_enqueue_script('ibr-tool', IBR_URL . 'assets/ibr-133.js', [], '1.3.3', true);
        }
    }
});

add_action('wp_head', function () {
    global $post;
    if (is_a($post, 'WP_Post') && has_shortcode($post->post_content, 'ibr_home')) {
        $map = ['imports' => [
            'onnxruntime-web' => IBR_URL . 'assets/engine/ort.js',
            'onnxruntime-web/webgpu' => IBR_URL . 'assets/engine/ort-webgpu.js',
        ]];
        echo '<script type="importmap">' . wp_json_encode($map) . '</script>' . "\n";
    }
}, 1);

add_shortcode('ibr_home', function () {
    $html = file_get_contents(__DIR__ . '/template.html');
    $map = [
        '__EX_PERSON_BEFORE__'  => IBR_URL . 'examples/person-before.jpg?v=1.3.3',
        '__EX_PERSON_AFTER__'   => IBR_URL . 'examples/person-after.png?v=1.3.3',
        '__EX_DOG_BEFORE__'     => IBR_URL . 'examples/dog-before.jpg?v=1.3.3',
        '__EX_DOG_AFTER__'      => IBR_URL . 'examples/dog-after.png?v=1.3.3',
        '__EX_PRODUCT_BEFORE__' => IBR_URL . 'examples/product-before.jpg?v=1.3.3',
        '__EX_PRODUCT_AFTER__'  => IBR_URL . 'examples/product-after.png?v=1.3.3',
    ];
    return str_replace(array_keys($map), array_values($map), $html);
});
