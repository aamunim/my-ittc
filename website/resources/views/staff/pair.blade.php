<div class="pair">
    @include('staff.field', ['name' => "{$name}_en", 'value' => $en, 'language' => __('English')])
    @include('staff.field', ['name' => $name, 'value' => $bn, 'language' => __('Bangla')])
</div>
