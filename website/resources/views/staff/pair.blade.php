<div class="pair">
    @include('staff.field', ['name' => "{$name}_en", 'value' => $en, 'language' => 'ইংরেজি'])
    @include('staff.field', ['name' => $name, 'value' => $bn, 'language' => 'বাংলা'])
</div>
