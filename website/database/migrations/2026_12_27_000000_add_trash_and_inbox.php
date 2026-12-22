<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const TABLES = ['items', 'people', 'albums', 'photos', 'pages', 'links', 'messages'];

    public function up(): void
    {
        foreach (self::TABLES as $name) {
            Schema::table($name, fn (Blueprint $table) => $table->softDeletes());
        }
        Schema::table('messages', function (Blueprint $table) {
            $table->timestamp('seen_at')->nullable();
            $table->string('answered_by')->nullable();
            $table->text('note')->nullable();
        });
    }

    public function down(): void
    {
        foreach (self::TABLES as $name) {
            Schema::table($name, fn (Blueprint $table) => $table->dropSoftDeletes());
        }
        Schema::table('messages', function (Blueprint $table) {
            $table->dropColumn(['seen_at', 'answered_by', 'note']);
        });
    }
};
